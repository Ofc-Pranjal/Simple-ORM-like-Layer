class QueryBuilder {
  /**
   * @param {Object} model The Model class or instance context
   */
  constructor(model) {
    this.model = model;
    this.selectFields = [];
    this.whereConditions = [];
    this.limitVal = undefined;
    this.offsetVal = undefined;
    this.orderByVal = [];
    this.includes = [];
  }

  /**
   * Select specific fields.
   * @param {...string|string[]} fields
   */
  select(...fields) {
    const flatFields = fields.flat();
    this.selectFields.push(...flatFields);
    return this;
  }

  /**
   * Add a where condition joined by AND.
   */
  where(field, operator, value) {
    if (typeof field === 'object' && field !== null) {
      for (const [key, val] of Object.entries(field)) {
        this._addCondition('AND', key, val);
      }
      return this;
    }
    return this._addCondition('AND', field, operator, value);
  }

  /**
   * Alias for where.
   */
  andWhere(field, operator, value) {
    return this.where(field, operator, value);
  }

  /**
   * Add a where condition joined by OR.
   */
  orWhere(field, operator, value) {
    if (typeof field === 'object' && field !== null) {
      for (const [key, val] of Object.entries(field)) {
        this._addCondition('OR', key, val);
      }
      return this;
    }
    return this._addCondition('OR', field, operator, value);
  }

  _addCondition(joiner, field, operator, value) {
    // If only field and value are passed, e.g. where('name', 'John')
    if (value === undefined) {
      value = operator;
      operator = '=';
    }

    // Check if value is an operator object, e.g. { $gt: 18 }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const entries = Object.entries(value);
      if (entries.length > 0) {
        const [opKey, opVal] = entries[0];
        let op = '=';
        if (opKey === '$gt') op = '>';
        if (opKey === '$gte') op = '>=';
        if (opKey === '$lt') op = '<';
        if (opKey === '$lte') op = '<=';
        if (opKey === '$ne') op = '!=';
        if (opKey === '$like') op = 'like';
        if (opKey === '$in') op = 'in';
        if (opKey === '$nin') op = 'not in';

        this.whereConditions.push({
          field,
          operator: op,
          value: opVal,
          joiner
        });
        return this;
      }
    }

    this.whereConditions.push({
      field,
      operator,
      value,
      joiner
    });
    return this;
  }

  /**
   * Set limit.
   */
  limit(n) {
    this.limitVal = Number(n);
    return this;
  }

  /**
   * Set offset.
   */
  offset(n) {
    this.offsetVal = Number(n);
    return this;
  }

  /**
   * Set sorting order.
   * @param {string} field
   * @param {'asc'|'desc'} [direction='asc']
   */
  orderBy(field, direction = 'asc') {
    this.orderByVal.push({
      field,
      direction: String(direction).toLowerCase() === 'desc' ? 'desc' : 'asc'
    });
    return this;
  }

  /**
   * Eager load a relationship.
   * @param {string|string[]} relationName
   */
  include(...relations) {
    this.includes.push(...relations.flat());
    return this;
  }

  /**
   * Execute the query and return matching model instances.
   * @returns {Promise<Array<Object>>}
   */
  async execute() {
    const options = {
      where: this.whereConditions,
      limit: this.limitVal,
      offset: this.offsetVal,
      orderBy: this.orderByVal,
      select: this.selectFields,
      include: this.includes
    };
    return this.model._executeFind(options);
  }

  /**
   * Execute the query and return the first matching instance or null.
   * @returns {Promise<Object|null>}
   */
  async first() {
    this.limit(1);
    const results = await this.execute();
    return results.length > 0 ? results[0] : null;
  }

  /**
   * Get the count of matching records.
   * @returns {Promise<number>}
   */
  async count() {
    return this.model._executeCount(this.whereConditions);
  }
}

module.exports = QueryBuilder;
