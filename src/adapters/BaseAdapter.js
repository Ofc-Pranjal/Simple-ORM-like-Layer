/**
 * Base class for database adapters.
 * All custom adapters must implement these methods.
 */
class BaseAdapter {
  /**
   * Connect to the database.
   * @returns {Promise<void>}
   */
  async connect() {
    throw new Error('connect() not implemented');
  }

  /**
   * Disconnect from the database.
   * @returns {Promise<void>}
   */
  async disconnect() {
    throw new Error('disconnect() not implemented');
  }

  /**
   * Define or create a table/collection for the model.
   * @param {string} modelName
   * @param {Object} schemaDefinition
   * @returns {Promise<void>}
   */
  async createTable(modelName, schemaDefinition) {
    throw new Error('createTable() not implemented');
  }

  /**
   * Insert a new record into the database.
   * @param {string} modelName
   * @param {Object} data
   * @returns {Promise<Object>} The inserted record
   */
  async insert(modelName, data) {
    throw new Error('insert() not implemented');
  }

  /**
   * Find records matching the query options.
   * @param {string} modelName
   * @param {Object} options Query options (where, limit, offset, orderBy, select, include)
   * @returns {Promise<Array<Object>>}
   */
  async find(modelName, options = {}) {
    throw new Error('find() not implemented');
  }

  /**
   * Update matching records in the database.
   * @param {string} modelName
   * @param {Object} filter Filter criteria for matching records
   * @param {Object} data Updated field values
   * @returns {Promise<Array<Object>>} The updated records
   */
  async update(modelName, filter, data) {
    throw new Error('update() not implemented');
  }

  /**
   * Delete matching records from the database.
   * @param {string} modelName
   * @param {Object} filter Filter criteria for matching records
   * @returns {Promise<number>} The number of deleted records
   */
  async delete(modelName, filter) {
    throw new Error('delete() not implemented');
  }

  /**
   * Count matching records in the database.
   * @param {string} modelName
   * @param {Object} filter Filter criteria for matching records
   * @returns {Promise<number>}
   */
  async count(modelName, filter) {
    throw new Error('count() not implemented');
  }
}

module.exports = BaseAdapter;
