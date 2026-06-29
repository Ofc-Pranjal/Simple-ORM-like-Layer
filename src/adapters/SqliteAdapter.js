const { DatabaseSync } = require('node:sqlite');
const BaseAdapter = require('./BaseAdapter');

class SqliteAdapter extends BaseAdapter {
  constructor(config = {}) {
    super();
    this.filepath = config.filepath || ':memory:';
    this.db = null;
    this.schemas = {};
    this.connected = false;
  }

  async connect() {
    if (!this.db) {
      this.db = new DatabaseSync(this.filepath);
      this.connected = true;
    }
  }

  async disconnect() {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
    this.connected = false;
  }

  async createTable(modelName, schemaDefinition) {
    this.schemas[modelName] = schemaDefinition;
    const columnsSql = this._compileSchema(schemaDefinition);
    const sql = `CREATE TABLE IF NOT EXISTS "${modelName}" (${columnsSql})`;
    this.db.exec(sql);
  }

  _compileSchema(schemaDefinition) {
    const columns = [];
    for (const [fieldName, rules] of Object.entries(schemaDefinition)) {
      let sqliteType = 'TEXT';
      let pkExpr = '';

      if (rules.type === 'number') {
        sqliteType = 'INTEGER';
      } else if (rules.type === 'boolean') {
        sqliteType = 'INTEGER';
      }

      if (rules.primary) {
        if (rules.type === 'number') {
          pkExpr = 'PRIMARY KEY AUTOINCREMENT';
        } else {
          pkExpr = 'PRIMARY KEY';
        }
      }

      const constraints = [];
      if (pkExpr) {
        constraints.push(pkExpr);
      }
      if (rules.required && !rules.primary) {
        constraints.push('NOT NULL');
      }
      if (rules.unique && !rules.primary) {
        constraints.push('UNIQUE');
      }

      columns.push(`"${fieldName}" ${sqliteType} ${constraints.join(' ')}`.trim());
    }
    return columns.join(', ');
  }

  _getPrimaryKey(modelName) {
    const schema = this.schemas[modelName] || {};
    for (const [key, field] of Object.entries(schema)) {
      if (field.primary) return key;
    }
    return 'id';
  }

  _toStorageVal(val, modelName, fieldName) {
    if (val === null || val === undefined) return null;
    const schema = this.schemas[modelName] || {};
    const fieldDef = schema[fieldName];

    if (!fieldDef) return val;

    if (fieldDef.type === 'boolean') {
      return val ? 1 : 0;
    }
    if (fieldDef.type === 'date') {
      return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
    }
    if (fieldDef.type === 'object' || fieldDef.type === 'array') {
      return JSON.stringify(val);
    }
    return val;
  }

  _fromStorageVal(val, modelName, fieldName) {
    if (val === null || val === undefined) return val;
    const schema = this.schemas[modelName] || {};
    const fieldDef = schema[fieldName];

    if (!fieldDef) return val;

    if (fieldDef.type === 'boolean') {
      return val === 1 || val === true || String(val) === '1';
    }
    if (fieldDef.type === 'date') {
      return new Date(val);
    }
    if (fieldDef.type === 'object' || fieldDef.type === 'array') {
      if (typeof val !== 'string') return val;
      try {
        return JSON.parse(val);
      } catch (err) {
        return val;
      }
    }
    return val;
  }

  _deserializeRow(row, modelName) {
    if (!row) return row;
    const deserialized = {};
    for (const [fieldName, val] of Object.entries(row)) {
      deserialized[fieldName] = this._fromStorageVal(val, modelName, fieldName);
    }
    return deserialized;
  }

  _normalizeWhere(where) {
    if (!where) return [];
    if (Array.isArray(where)) return where;

    return Object.entries(where).map(([field, value]) => {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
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

  _buildWhereClause(modelName, conditions, params) {
    if (!conditions || conditions.length === 0) return '';

    const clauses = [];
    conditions.forEach((cond, index) => {
      const field = cond.field;
      const op = cond.operator.toUpperCase();
      const val = cond.value;
      const joiner = index === 0 ? '' : ` ${cond.joiner || 'AND'} `;

      if (op === 'IN' || op === 'NOT IN') {
        if (Array.isArray(val)) {
          const placeholders = val.map(() => '?').join(', ');
          clauses.push(`${joiner}"${field}" ${op} (${placeholders})`);
          params.push(...val.map(v => this._toStorageVal(v, modelName, field)));
        } else {
          clauses.push(`${joiner}"${field}" ${op} (?)`);
          params.push(this._toStorageVal(val, modelName, field));
        }
      } else {
        clauses.push(`${joiner}"${field}" ${op} ?`);
        params.push(this._toStorageVal(val, modelName, field));
      }
    });

    return ' WHERE ' + clauses.join('');
  }

  async insert(modelName, data) {
    const pk = this._getPrimaryKey(modelName);
    const schema = this.schemas[modelName] || {};
    const record = { ...data };

    const keys = [];
    const placeholders = [];
    const values = [];

    for (const [key, val] of Object.entries(record)) {
      keys.push(`"${key}"`);
      placeholders.push('?');
      values.push(this._toStorageVal(val, modelName, key));
    }

    const sql = `INSERT INTO "${modelName}" (${keys.join(', ')}) VALUES (${placeholders.join(', ')})`;
    
    try {
      const stmt = this.db.prepare(sql);
      const info = stmt.run(...values);

      // Fetch the full inserted row (using rowid if auto-increment numeric pk)
      let row;
      if (record[pk] !== undefined && record[pk] !== null) {
        const findSql = `SELECT * FROM "${modelName}" WHERE "${pk}" = ? LIMIT 1`;
        row = this.db.prepare(findSql).get(this._toStorageVal(record[pk], modelName, pk));
      } else {
        const findSql = `SELECT * FROM "${modelName}" WHERE rowid = ? LIMIT 1`;
        row = this.db.prepare(findSql).get(info.lastInsertRowid);
      }

      return this._deserializeRow(row, modelName);
    } catch (err) {
      if (err.message.includes('UNIQUE constraint failed')) {
        throw new Error(`Unique constraint violation: ${err.message}`);
      }
      throw err;
    }
  }

  async find(modelName, options = {}) {
    const selectCols = options.select && options.select.length > 0
      ? options.select.map(c => `"${c}"`).join(', ')
      : '*';

    let sql = `SELECT ${selectCols} FROM "${modelName}"`;
    const params = [];

    // WHERE
    const conditions = this._normalizeWhere(options.where);
    sql += this._buildWhereClause(modelName, conditions, params);

    // ORDER BY
    if (options.orderBy && options.orderBy.length > 0) {
      const orderClauses = options.orderBy.map(order => {
        const dir = String(order.direction).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
        return `"${order.field}" ${dir}`;
      });
      sql += ' ORDER BY ' + orderClauses.join(', ');
    }

    // LIMIT & OFFSET
    if (options.limit !== undefined) {
      sql += ' LIMIT ?';
      params.push(Number(options.limit));
      if (options.offset !== undefined) {
        sql += ' OFFSET ?';
        params.push(Number(options.offset));
      }
    } else if (options.offset !== undefined) {
      // SQLite requires LIMIT if OFFSET is used.
      sql += ' LIMIT -1 OFFSET ?';
      params.push(Number(options.offset));
    }

    const rows = this.db.prepare(sql).all(...params);
    return rows.map(row => this._deserializeRow(row, modelName));
  }

  async update(modelName, filter, data) {
    const pk = this._getPrimaryKey(modelName);
    const conditions = this._normalizeWhere(filter);
    
    // First, find the records matching the filter so we can return them and target their primary keys
    const selectParams = [];
    const selectSql = `SELECT "${pk}" FROM "${modelName}"` + this._buildWhereClause(modelName, conditions, selectParams);
    const matchingRows = this.db.prepare(selectSql).all(...selectParams);

    if (matchingRows.length === 0) return [];

    const pkValues = matchingRows.map(r => r[pk]);

    // Build UPDATE query
    const setClauses = [];
    const setParams = [];

    for (const [key, val] of Object.entries(data)) {
      if (key === pk) continue; // Do not update primary key
      setClauses.push(`"${key}" = ?`);
      setParams.push(this._toStorageVal(val, modelName, key));
    }

    if (setClauses.length === 0) {
      // Nothing to update, return the rows
      const fetchParams = [];
      const fetchSql = `SELECT * FROM "${modelName}"` + this._buildWhereClause(modelName, [{ field: pk, operator: 'IN', value: pkValues, joiner: 'AND' }], fetchParams);
      const rows = this.db.prepare(fetchSql).all(...fetchParams);
      return rows.map(row => this._deserializeRow(row, modelName));
    }

    const updateParams = [...setParams];
    const updateWhereConditions = [{ field: pk, operator: 'IN', value: pkValues, joiner: 'AND' }];
    const updateSql = `UPDATE "${modelName}" SET ${setClauses.join(', ')}` + this._buildWhereClause(modelName, updateWhereConditions, updateParams);
    
    try {
      this.db.prepare(updateSql).run(...updateParams);

      // Fetch updated rows
      const fetchParams = [];
      const fetchSql = `SELECT * FROM "${modelName}"` + this._buildWhereClause(modelName, [{ field: pk, operator: 'IN', value: pkValues, joiner: 'AND' }], fetchParams);
      const rows = this.db.prepare(fetchSql).all(...fetchParams);
      return rows.map(row => this._deserializeRow(row, modelName));
    } catch (err) {
      if (err.message.includes('UNIQUE constraint failed')) {
        throw new Error(`Unique constraint violation: ${err.message}`);
      }
      throw err;
    }
  }

  async delete(modelName, filter) {
    const conditions = this._normalizeWhere(filter);
    const params = [];
    const sql = `DELETE FROM "${modelName}"` + this._buildWhereClause(modelName, conditions, params);
    
    const info = this.db.prepare(sql).run(...params);
    return info.changes;
  }

  async count(modelName, filter) {
    const conditions = this._normalizeWhere(filter);
    const params = [];
    const sql = `SELECT COUNT(*) as count FROM "${modelName}"` + this._buildWhereClause(modelName, conditions, params);
    
    const row = this.db.prepare(sql).get(...params);
    return row ? row.count : 0;
  }
}

module.exports = SqliteAdapter;
