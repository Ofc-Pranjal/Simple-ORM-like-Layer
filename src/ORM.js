const InMemoryAdapter = require('./adapters/InMemoryAdapter');
const SqliteAdapter = require('./adapters/SqliteAdapter');
const { createModelClass } = require('./Model');

class ORM {
  constructor(config = {}) {
    this.config = config;
    this.models = {};
    
    const adapterType = String(config.adapter || 'memory').toLowerCase();
    if (adapterType === 'sqlite') {
      this.adapter = new SqliteAdapter(config);
    } else {
      this.adapter = new InMemoryAdapter();
    }
  }

  async connect() {
    await this.adapter.connect();
    
    // In case models were defined prior to connection, initialize tables now.
    for (const [name, modelClass] of Object.entries(this.models)) {
      await this.adapter.createTable(name, modelClass.schema);
    }
  }

  async disconnect() {
    await this.adapter.disconnect();
  }

  /**
   * Define and register a model.
   * @param {string} name
   * @param {Object} schemaDefinition
   * @returns {Object} Model class
   */
  model(name, schemaDefinition) {
    if (this.models[name]) {
      return this.models[name];
    }

    const ModelClass = createModelClass(name, schemaDefinition, this);
    this.models[name] = ModelClass;

    // Trigger table creation. If connected, it runs immediately. 
    // If not, it will run again on connect().
    if (this.adapter.connected) {
      this.adapter.createTable(name, schemaDefinition).catch(err => {
        console.error(`Failed to create table for model '${name}':`, err);
      });
    }

    return ModelClass;
  }
}

module.exports = ORM;
