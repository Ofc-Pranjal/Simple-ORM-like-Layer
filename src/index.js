const ORM = require('./ORM');

let defaultOrm = null;

/**
   * Helper to retrieve the default active ORM instance, initializing it in-memory if needed.
   * @returns {ORM}
   */
function getDefaultORM() {
  if (!defaultOrm) {
    defaultOrm = new ORM({ adapter: 'memory' });
    defaultOrm.connect().catch(err => {
      console.error('Failed to initialize default in-memory ORM:', err);
    });
  }
  return defaultOrm;
}

/**
 * Configure and connect the global ORM singleton.
 * @param {Object} config Connection config (e.g. { adapter: 'sqlite', filepath: ':memory:' })
 * @returns {Promise<void>}
 */
async function connect(config = {}) {
  if (defaultOrm) {
    try {
      await defaultOrm.disconnect();
    } catch (e) {
      // ignore
    }
  }
  defaultOrm = new ORM(config);
  await defaultOrm.connect();
}

/**
 * Define a model using the global ORM connection.
 * @param {string} name
 * @param {Object} schemaDefinition
 * @returns {Object}
 */
function model(name, schemaDefinition) {
  return getDefaultORM().model(name, schemaDefinition);
}

module.exports = {
  ORM,
  connect,
  model,
  getDefaultORM
};
