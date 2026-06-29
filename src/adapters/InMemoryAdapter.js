const BaseAdapter = require('./BaseAdapter');

class InMemoryAdapter extends BaseAdapter {
  constructor() {
    super();
    this.tables = {};
    this.autoIncrement = {};
    this.schemas = {};
    this.connected = false;
  }

  async connect() {
    this.connected = true;
  }

  async disconnect() {
    this.connected = false;
  }

  async createTable(modelName, schemaDefinition) {
    if (!this.tables[modelName]) {
      this.tables[modelName] = [];
      this.autoIncrement[modelName] = 1;
      this.schemas[modelName] = schemaDefinition;
    }
  }

  /**
   * Helper to find primary key field name.
   */
  _getPrimaryKey(modelName) {
    const schema = this.schemas[modelName] || {};
    for (const [key, field] of Object.entries(schema)) {
      if (field.primary) return key;
    }
    return 'id'; // default fallback
  }

  /**
   * Custom deep clone helper to preserve Date instances.
   */
  _clone(obj) {
    if (obj === null || typeof obj !== 'object') return obj;
    if (obj instanceof Date) return new Date(obj.getTime());
    if (Array.isArray(obj)) {
      return obj.map(item => this._clone(item));
    }
    const cloned = {};
    for (const [key, val] of Object.entries(obj)) {
      cloned[key] = this._clone(val);
    }
    return cloned;
  }

  /**
   * Helper to evaluate a record against where conditions.
   */
  _matchRecord(record, conditions) {
    if (!conditions || conditions.length === 0) return true;

    let match = true;
    for (let i = 0; i < conditions.length; i++) {
      const cond = conditions[i];
      const fieldVal = record[cond.field];
      const condMatch = this._evalCondition(fieldVal, cond.operator, cond.value);

      if (i === 0) {
        match = condMatch;
      } else {
        if (cond.joiner === 'OR') {
          match = match || condMatch;
        } else {
          match = match && condMatch;
        }
      }
    }
    return match;
  }

  _evalCondition(fieldVal, operator, targetVal) {
    const op = operator.toLowerCase();
    switch (op) {
      case '=':
      case '==':
      case '===':
        return fieldVal === targetVal;
      case '!=':
      case '<>':
      case '!==':
        return fieldVal !== targetVal;
      case '>':
        return fieldVal > targetVal;
      case '>=':
        return fieldVal >= targetVal;
      case '<':
        return fieldVal < targetVal;
      case '<=':
        return fieldVal <= targetVal;
      case 'like':
        if (typeof fieldVal !== 'string') return false;
        // Escape special regex chars except %
        const escaped = String(targetVal).replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
        const regexStr = '^' + escaped.replace(/%/g, '.*') + '$';
        return new RegExp(regexStr, 'i').test(fieldVal);
      case 'in':
        return Array.isArray(targetVal) && targetVal.includes(fieldVal);
      case 'not in':
        return Array.isArray(targetVal) && !targetVal.includes(fieldVal);
      default:
        return false;
    }
  }

  /**
   * Normalize query filters to an array of condition objects.
   */
  _normalizeWhere(where) {
    if (!where) return [];
    if (Array.isArray(where)) return where; // already parsed/built conditions

    // Handle object queries: { name: 'John', role: 'admin' }
    return Object.entries(where).map(([field, value]) => {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        // Handle operator objects: { age: { $gt: 18 } }
        const [opKey, val] = Object.entries(value)[0];
        let operator = '=';
        if (opKey === '$gt') operator = '>';
        if (opKey === '$gte') operator = '>=';
        if (opKey === '$lt') operator = '<';
        if (opKey === '$lte') operator = '<=';
        if (opKey === '$ne') operator = '!=';
        if (opKey === '$like') operator = 'like';
        if (opKey === '$in') operator = 'in';
        return { field, operator, value: val, joiner: 'AND' };
      }
      return { field, operator: '=', value, joiner: 'AND' };
    });
  }

  /**
   * Check unique constraints.
   */
  _checkUniqueness(modelName, data, excludePkValue = null) {
    const schema = this.schemas[modelName] || {};
    const pk = this._getPrimaryKey(modelName);
    const table = this.tables[modelName] || [];

    for (const [field, def] of Object.entries(schema)) {
      if (def.unique && data[field] !== undefined && data[field] !== null) {
        const val = data[field];
        const conflict = table.some(row => {
          if (excludePkValue !== null && row[pk] === excludePkValue) {
            return false;
          }
          return row[field] === val;
        });
        if (conflict) {
          throw new Error(`Unique constraint violation: record with ${field}='${val}' already exists in ${modelName}.`);
        }
      }
    }
  }

  async insert(modelName, data) {
    const pk = this._getPrimaryKey(modelName);
    const schema = this.schemas[modelName] || {};
    const record = this._clone(data);

    // Auto-generate numeric primary key if not provided
    if (record[pk] === undefined || record[pk] === null) {
      if (schema[pk] && schema[pk].type === 'number') {
        record[pk] = this.autoIncrement[modelName]++;
      } else if (schema[pk] && schema[pk].type === 'string') {
        record[pk] = `${modelName.toLowerCase()}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      }
    }

    // Check unique constraints
    this._checkUniqueness(modelName, record);

    this.tables[modelName].push(record);
    return this._clone(record);
  }

  async find(modelName, options = {}) {
    const table = this.tables[modelName] || [];
    const conditions = this._normalizeWhere(options.where);

    // 1. Filter
    let results = table.filter(row => this._matchRecord(row, conditions));

    // 2. Sort
    if (options.orderBy && options.orderBy.length > 0) {
      results.sort((a, b) => {
        for (const order of options.orderBy) {
          const field = order.field;
          const direction = String(order.direction).toLowerCase() === 'desc' ? -1 : 1;
          const valA = a[field];
          const valB = b[field];

          if (valA === valB) continue;
          if (valA === undefined || valA === null) return 1 * direction;
          if (valB === undefined || valB === null) return -1 * direction;

          if (valA < valB) return -1 * direction;
          if (valA > valB) return 1 * direction;
        }
        return 0;
      });
    }

    // 3. Offset & Limit
    if (options.offset !== undefined) {
      results = results.slice(options.offset);
    }
    if (options.limit !== undefined) {
      results = results.slice(0, options.limit);
    }

    // 4. Select Projection
    if (options.select && Array.isArray(options.select) && options.select.length > 0) {
      const selectFields = options.select;
      results = results.map(row => {
        const projected = {};
        for (const field of selectFields) {
          projected[field] = row[field];
        }
        return projected;
      });
    }

    return this._clone(results);
  }

  async update(modelName, filter, data) {
    const pk = this._getPrimaryKey(modelName);
    const table = this.tables[modelName] || [];
    const conditions = this._normalizeWhere(filter);

    const updatedRecords = [];

    for (let i = 0; i < table.length; i++) {
      const row = table[i];
      if (this._matchRecord(row, conditions)) {
        const mergedData = { ...row, ...data };
        // Ensure primary key is not updated
        mergedData[pk] = row[pk];

        // Check unique constraints against other records
        this._checkUniqueness(modelName, mergedData, row[pk]);

        table[i] = mergedData;
        updatedRecords.push(this._clone(mergedData));
      }
    }

    return updatedRecords;
  }

  async delete(modelName, filter) {
    const table = this.tables[modelName] || [];
    const conditions = this._normalizeWhere(filter);
    const originalLength = table.length;

    this.tables[modelName] = table.filter(row => !this._matchRecord(row, conditions));
    return originalLength - this.tables[modelName].length;
  }

  async count(modelName, filter) {
    const table = this.tables[modelName] || [];
    const conditions = this._normalizeWhere(filter);
    return table.filter(row => this._matchRecord(row, conditions)).length;
  }
}

module.exports = InMemoryAdapter;
