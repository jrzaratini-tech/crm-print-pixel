const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

function createMemoryDb() {
  const collections = new Map();
  const getCollection = name => {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name);
  };
  const snapshotFor = records => {
    const docs = Array.from(records.entries()).map(([id, value]) => ({ id, data: () => value }));
    return { docs, size: docs.length, forEach: callback => docs.forEach(callback) };
  };
  const setNestedValue = (target, dottedKey, value) => {
    const parts = dottedKey.split('.');
    const last = parts.pop();
    const parent = parts.reduce((current, part) => current[part] ||= {}, target);
    parent[last] = value;
  };
  const queryFor = (records, predicates = []) => ({
    get: async () => snapshotFor(new Map(Array.from(records.entries()).filter(([, data]) =>
      predicates.every(([field, expected]) => field.split('.').reduce((value, part) => value?.[part], data) === expected)
    ))),
    where: (field, operator, expected) => {
      if (operator !== '==') throw new Error(`Operador de consulta não suportado em memória: ${operator}`);
      return queryFor(records, [...predicates, [field, expected]]);
    }
  });

  return {
    collection: name => {
      const records = getCollection(name);
      return {
        add: async data => {
          const id = 'mock-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
          records.set(id, data);
          return { id };
        },
        get: async () => snapshotFor(records),
        where: (field, operator, expected) => queryFor(records).where(field, operator, expected),
        doc: id => ({
          create: async data => {
            if (records.has(id)) {
              const error = new Error('Documento ja existe');
              error.code = 6;
              throw error;
            }
            records.set(id, data);
          },
          set: async (data, options = {}) => records.set(id, options.merge ? { ...(records.get(id) || {}), ...data } : data),
          get: async () => ({ exists: records.has(id), data: () => records.get(id) }),
          update: async updates => {
            if (!records.has(id)) throw new Error('Documento nao encontrado');
            const data = { ...records.get(id) };
            Object.entries(updates).forEach(([key, value]) => setNestedValue(data, key, value));
            records.set(id, data);
          },
          delete: async () => records.delete(id)
        })
      };
    }
  };
}

function readServiceAccount() {
  const rawCredential = process.env.FIREBASE_SERVICE_ACCOUNT
    || process.env.FIREBASE_SERVICE_ACCOUNT_JSON
    || process.env.FIREBASE_SERVICE_ACCOUNT_BASE64
    || '';
  const credentialFile = process.env.FIREBASE_SERVICE_ACCOUNT_FILE
    || process.env.GOOGLE_APPLICATION_CREDENTIALS
    || '';

  let credentialSource = rawCredential.trim();

  if (!credentialSource && credentialFile.trim()) {
    credentialSource = fs.readFileSync(credentialFile.trim(), 'utf8').trim();
  }

  if (!credentialSource) {
    if (IS_PRODUCTION) throw new Error('Configure FIREBASE_SERVICE_ACCOUNT, FIREBASE_SERVICE_ACCOUNT_FILE ou GOOGLE_APPLICATION_CREDENTIALS antes de iniciar o CRM em producao.');
    console.warn('Firebase nao configurado. Usando banco em memoria para desenvolvimento.');
    return null;
  }

  if (!credentialSource.startsWith('{')) {
    credentialSource = Buffer.from(credentialSource, 'base64').toString('utf8').trim();
  }

  const serviceAccount = JSON.parse(credentialSource);
  if (!serviceAccount.private_key) throw new Error('Credencial Firebase nao possui private_key.');
  serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
  return serviceAccount;
}

const serviceAccount = readServiceAccount();

if (!serviceAccount) {
  module.exports = { db: createMemoryDb() };
} else {
  try {
    const app = initializeApp({ credential: cert(serviceAccount) });
    module.exports = { db: getFirestore(app) };
    console.log(`Firebase conectado ao projeto ${serviceAccount.project_id}.`);
  } catch (error) {
    console.error('Erro ao inicializar Firebase:', error.message);
    if (IS_PRODUCTION) throw error;
    console.warn('Usando banco em memoria para desenvolvimento.');
    module.exports = { db: createMemoryDb() };
  }
}
