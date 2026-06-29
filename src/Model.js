const QueryBuilder = require('./QueryBuilder');

class ModelInstance {
  constructor(modelClass, data) {
    this._modelClass = modelClass;
    this._originalData = { ...data };
    
    // Copy data properties directly to the instance
    Object.assign(this, data);

    // Register lazy loading helpers for relationships
    this._setupRelationshipMethods();
  }

  _setupRelationshipMethods() {
    const modelClass = this._modelClass;
    const pk = modelClass.primaryKey;
    const pkVal = this[pk];

    // HasMany lazy loaders
    for (const rel of modelClass.relationships.hasMany) {
      const methodName = `get${rel.as.charAt(0).toUpperCase() + rel.as.slice(1)}`;
      this[methodName] = async (query = {}) => {
        // Query the target model matching foreignKey = this.primaryKey
        return rel.target.find({
          ...query,
          [rel.foreignKey]: pkVal
        });
      };
    }

    // BelongsTo lazy loaders
    for (const rel of modelClass.relationships.belongsTo) {
      const methodName = `get${rel.as.charAt(0).toUpperCase() + rel.as.slice(1)}`;
      this[methodName] = async () => {
        const fkVal = this[rel.foreignKey];
        if (fkVal === undefined || fkVal === null) return null;
        return rel.target.findById(fkVal);
      };
    }

    // HasOne lazy loaders
    for (const rel of modelClass.relationships.hasOne) {
      const methodName = `get${rel.as.charAt(0).toUpperCase() + rel.as.slice(1)}`;
      this[methodName] = async () => {
        return rel.target.findOne({
          [rel.foreignKey]: pkVal
        });
      };
    }
  }

  /**
   * Save any modified local fields to the database.
   * @returns {Promise<this>}
   */
  async save() {
    const modelClass = this._modelClass;
    const pk = modelClass.primaryKey;
    const pkVal = this[pk];

    const dataToSave = {};
    const schemaFields = Object.keys(modelClass.schema);

    for (const field of schemaFields) {
      if (field !== pk && this[field] !== undefined) {
        dataToSave[field] = this[field];
      }
    }

    // Validate only updated fields
    modelClass.validate(dataToSave, { isUpdate: true });

    const updatedRows = await modelClass.update(pkVal, dataToSave);
    if (updatedRows.length > 0) {
      // Refresh instance with updated data
      const refreshed = updatedRows[0];
      Object.assign(this, refreshed);
      this._originalData = { ...refreshed };
    }
    return this;
  }

  /**
   * Delete this record from the database.
   * @returns {Promise<void>}
   */
  async destroy() {
    const modelClass = this._modelClass;
    const pk = modelClass.primaryKey;
    const pkVal = this[pk];
    await modelClass.delete(pkVal);
  }

  /**
   * Convert instance to a simple JSON object.
   */
  toJSON() {
    const json = {};
    const schemaFields = Object.keys(this._modelClass.schema);
    
    // Copy schema properties
    for (const field of schemaFields) {
      if (this[field] !== undefined) {
        json[field] = this[field];
      }
    }

    // Include eager-loaded relationship fields
    const relationKeys = [
      ...this._modelClass.relationships.hasMany.map(r => r.as),
      ...this._modelClass.relationships.belongsTo.map(r => r.as),
      ...this._modelClass.relationships.hasOne.map(r => r.as)
    ];

    for (const relKey of relationKeys) {
      if (this[relKey] !== undefined) {
        if (Array.isArray(this[relKey])) {
          json[relKey] = this[relKey].map(item =>
            item instanceof ModelInstance ? item.toJSON() : item
          );
        } else if (this[relKey] instanceof ModelInstance) {
          json[relKey] = this[relKey].toJSON();
        } else {
          json[relKey] = this[relKey];
        }
      }
    }

    return json;
  }
}

/**
 * Creates a dynamic Model class bound to a specific ORM instance.
 */
function createModelClass(name, schemaDefinition, ormInstance) {
  class Model extends ModelInstance {
    constructor(data) {
      super(Model, data);
    }
  }

  // Set static fields
  Model.modelName = name;
  Model.schema = schemaDefinition;
  Model.orm = ormInstance;

  // Identify primary key field
  Model.primaryKey = 'id';
  for (const [key, rules] of Object.entries(schemaDefinition)) {
    if (rules.primary) {
      Model.primaryKey = key;
      break;
    }
  }

  // Relationships registry
  Model.relationships = {
    hasMany: [],
    belongsTo: [],
    hasOne: []
  };

  /**
   * Define a HasMany relationship.
   * @param {Model} targetModel
   * @param {Object} [options={}]
   */
  Model.hasMany = function (targetModel, options = {}) {
    const foreignKey = options.foreignKey || `${name.toLowerCase()}Id`;
    const as = options.as || `${targetModel.modelName.toLowerCase()}s`;
    
    // Avoid double registering
    if (!Model.relationships.hasMany.some(r => r.as === as)) {
      Model.relationships.hasMany.push({ target: targetModel, foreignKey, as });
    }
  };

  /**
   * Define a BelongsTo relationship.
   * @param {Model} targetModel
   * @param {Object} [options={}]
   */
  Model.belongsTo = function (targetModel, options = {}) {
    const foreignKey = options.foreignKey || `${targetModel.modelName.toLowerCase()}Id`;
    const as = options.as || targetModel.modelName.toLowerCase();

    // Avoid double registering
    if (!Model.relationships.belongsTo.some(r => r.as === as)) {
      Model.relationships.belongsTo.push({ target: targetModel, foreignKey, as });
    }
  };

  /**
   * Define a HasOne relationship.
   * @param {Model} targetModel
   * @param {Object} [options={}]
   */
  Model.hasOne = function (targetModel, options = {}) {
    const foreignKey = options.foreignKey || `${name.toLowerCase()}Id`;
    const as = options.as || targetModel.modelName.toLowerCase();

    // Avoid double registering
    if (!Model.relationships.hasOne.some(r => r.as === as)) {
      Model.relationships.hasOne.push({ target: targetModel, foreignKey, as });
    }
  };

  /**
   * Validate fields against the model schema.
   * @param {Object} data
   * @param {Object} [options={}]
   */
  Model.validate = function (data, options = {}) {
    const isUpdate = options.isUpdate || false;
    const errors = [];

    for (const [fieldName, rules] of Object.entries(schemaDefinition)) {
      const val = data[fieldName];

      // Missing values
      if (val === undefined || val === null) {
        if (!isUpdate && rules.required && !rules.primary) {
          errors.push(`Field '${fieldName}' is required.`);
        }
        continue;
      }

      // Type checks
      const type = typeof val;
      if (rules.type === 'string' && type !== 'string') {
        errors.push(`Field '${fieldName}' must be a string (got ${type}).`);
      } else if (rules.type === 'number' && type !== 'number') {
        errors.push(`Field '${fieldName}' must be a number (got ${type}).`);
      } else if (rules.type === 'boolean' && type !== 'boolean') {
        errors.push(`Field '${fieldName}' must be a boolean (got ${type}).`);
      } else if (rules.type === 'array' && !Array.isArray(val)) {
        errors.push(`Field '${fieldName}' must be an array.`);
      } else if (rules.type === 'object' && (type !== 'object' || Array.isArray(val))) {
        errors.push(`Field '${fieldName}' must be an object.`);
      } else if (rules.type === 'date') {
        const d = new Date(val);
        if (isNaN(d.getTime())) {
          errors.push(`Field '${fieldName}' must be a valid Date.`);
        }
      }
    }

    if (errors.length > 0) {
      throw new Error(`Validation failed for model '${name}': ` + errors.join(' '));
    }
  };

  /**
   * Merge defined schemas with default values for new instances.
   */
  Model._applyDefaults = function (data) {
    const merged = { ...data };
    for (const [field, rules] of Object.entries(schemaDefinition)) {
      if (merged[field] === undefined && rules.default !== undefined) {
        merged[field] = typeof rules.default === 'function' ? rules.default() : rules.default;
      }
    }
    return merged;
  };

  /**
   * Create a new model instance and insert it into the database.
   */
  Model.create = async function (data) {
    let preparedData = Model._applyDefaults(data);
    Model.validate(preparedData);

    const insertedRow = await Model.orm.adapter.insert(name, preparedData);
    return new Model(insertedRow);
  };

  /**
   * Chainable Query Builder entry point.
   */
  Model.query = function () {
    return new QueryBuilder(Model);
  };

  /**
   * Base finder executing queries via the adapter and loading associations.
   */
  Model._executeFind = async function (options = {}) {
    const rows = await Model.orm.adapter.find(name, options);
    const instances = rows.map(row => new Model(row));

    // Eager load relations
    if (options.include && options.include.length > 0 && instances.length > 0) {
      for (const relName of options.include) {
        await Model._eagerLoadRelation(instances, relName);
      }
    }

    return instances;
  };

  Model._executeCount = async function (whereConditions) {
    return Model.orm.adapter.count(name, whereConditions);
  };

  /**
   * Eager load helper.
   */
  Model._eagerLoadRelation = async function (instances, relationName) {
    // 1. HasMany Relationship
    const hasManyRel = Model.relationships.hasMany.find(r => r.as === relationName);
    if (hasManyRel) {
      const { target, foreignKey, as } = hasManyRel;
      const ids = instances.map(inst => inst[Model.primaryKey]);

      const relatedRecords = await target.find({
        [foreignKey]: { $in: ids }
      });

      const grouped = {};
      for (const id of ids) {
        grouped[id] = [];
      }
      for (const rec of relatedRecords) {
        const fkVal = rec[foreignKey];
        if (grouped[fkVal]) {
          grouped[fkVal].push(rec);
        }
      }

      for (const inst of instances) {
        inst[as] = grouped[inst[Model.primaryKey]];
      }
      return;
    }

    // 2. BelongsTo Relationship
    const belongsToRel = Model.relationships.belongsTo.find(r => r.as === relationName);
    if (belongsToRel) {
      const { target, foreignKey, as } = belongsToRel;
      const targetPk = target.primaryKey;
      const fKeys = instances.map(inst => inst[foreignKey]).filter(val => val !== null && val !== undefined);

      if (fKeys.length === 0) {
        for (const inst of instances) {
          inst[as] = null;
        }
        return;
      }

      const relatedRecords = await target.find({
        [targetPk]: { $in: fKeys }
      });

      const mapped = {};
      for (const rec of relatedRecords) {
        mapped[rec[targetPk]] = rec;
      }

      for (const inst of instances) {
        const fkVal = inst[foreignKey];
        inst[as] = mapped[fkVal] || null;
      }
      return;
    }

    // 3. HasOne Relationship
    const hasOneRel = Model.relationships.hasOne.find(r => r.as === relationName);
    if (hasOneRel) {
      const { target, foreignKey, as } = hasOneRel;
      const ids = instances.map(inst => inst[Model.primaryKey]);

      const relatedRecords = await target.find({
        [foreignKey]: { $in: ids }
      });

      const mapped = {};
      for (const rec of relatedRecords) {
        mapped[rec[foreignKey]] = rec;
      }

      for (const inst of instances) {
        inst[as] = mapped[inst[Model.primaryKey]] || null;
      }
      return;
    }
  };

  /**
   * Find matching instances.
   */
  Model.find = async function (query = {}, options = {}) {
    return Model.query().where(query).include(options.include || []).execute();
  };

  /**
   * Find first matching instance.
   */
  Model.findOne = async function (query = {}, options = {}) {
    return Model.query().where(query).include(options.include || []).first();
  };

  /**
   * Find instance by primary key.
   */
  Model.findById = async function (id, options = {}) {
    return Model.findOne({ [Model.primaryKey]: id }, options);
  };

  /**
   * Update matching records.
   */
  Model.update = async function (idOrQuery, data) {
    let filter = {};
    if (typeof idOrQuery === 'object' && idOrQuery !== null) {
      filter = idOrQuery;
    } else {
      filter = { [Model.primaryKey]: idOrQuery };
    }

    // Validate schema updates
    Model.validate(data, { isUpdate: true });

    const updatedRows = await Model.orm.adapter.update(name, filter, data);
    return updatedRows.map(row => new Model(row));
  };

  /**
   * Delete matching records.
   */
  Model.delete = async function (idOrQuery) {
    let filter = {};
    if (typeof idOrQuery === 'object' && idOrQuery !== null) {
      filter = idOrQuery;
    } else {
      filter = { [Model.primaryKey]: idOrQuery };
    }

    return Model.orm.adapter.delete(name, filter);
  };

  return Model;
}

module.exports = {
  createModelClass,
  ModelInstance
};
