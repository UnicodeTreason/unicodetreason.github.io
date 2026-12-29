// Generic registry plus the field checker that gives definitions their
// defaults and readable error messages.
(function () {
  function fail(path, problem) {
    throw new Error(`${path}: ${problem}`);
  }

  const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  function checkValue(value, spec, path) {
    switch (spec.type) {
      case 'number':
        if (typeof value !== 'number' || !Number.isFinite(value)) fail(path, `must be a number, got ${JSON.stringify(value)}`);
        if (spec.integer && !Number.isInteger(value)) fail(path, `must be a whole number, got ${value}`);
        if (spec.min !== undefined && value < spec.min) fail(path, `must be at least ${spec.min}, got ${value}`);
        if (spec.max !== undefined && value > spec.max) fail(path, `must be at most ${spec.max}, got ${value}`);
        return value;
      case 'string':
        if (typeof value !== 'string' || (spec.required && value.trim() === '')) fail(path, 'must be text');
        if (spec.oneOf && !spec.oneOf.includes(value)) fail(path, `must be one of ${spec.oneOf.join(', ')}; got "${value}"`);
        return value;
      case 'boolean':
        if (typeof value !== 'boolean') fail(path, 'must be true or false');
        return value;
      case 'strings':
        if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) fail(path, 'must be a list of text values');
        return value.slice();
      case 'numberMap': {
        if (!isPlainObject(value)) fail(path, 'must be an object of numbers');
        const out = {};
        for (const key of Object.keys(value)) out[key] = checkValue(value[key], { type: 'number', min: spec.min }, `${path}.${key}`);
        return out;
      }
      case 'object':
        return checkFields(value, spec.fields, path);
      case 'any':
        return value;
      default:
        return fail(path, `has an unknown field type "${spec.type}"`);
    }
  }

  // Returns a new object with every field in `fields` checked and defaulted.
  function checkFields(raw, fields, path) {
    if (!isPlainObject(raw)) fail(path, 'must be an object');
    for (const key of Object.keys(raw)) {
      if (!Object.hasOwn(fields, key)) fail(path, `unknown field "${key}" (known: ${Object.keys(fields).join(', ')})`);
    }
    const out = {};
    for (const key of Object.keys(fields)) {
      const spec = fields[key];
      const value = raw[key];
      if (value === undefined) {
        if (spec.required) fail(path, `"${key}" is required`);
        out[key] = spec.default === undefined ? null : spec.default;
      } else if (value === null && !spec.required && spec.default === undefined) {
        out[key] = null;
      } else {
        out[key] = checkValue(value, spec, `${path}.${key}`);
      }
    }
    return out;
  }

  class Registry {
    // prepare(raw) returns the finished definition or throws.
    constructor(label, prepare) {
      this.label = label;
      this.prepare = prepare;
      this.items = new Map();
    }

    // Throws on any problem. register() is the forgiving version.
    validate(raw) {
      const name = `${this.label} "${(raw && raw.id) || '(no id)'}"`;
      if (!raw || typeof raw.id !== 'string' || !/^[a-z0-9-]+$/.test(raw.id)) {
        fail(name, 'id must use only lower-case letters, digits and dashes');
      }
      if (this.items.has(raw.id)) fail(name, 'this id is already registered');
      return Object.freeze(this.prepare(raw, name));
    }

    register(raw) {
      try {
        const item = this.validate(raw);
        this.items.set(item.id, item);
        return item;
      } catch (error) {
        SA.reportError(error.message);
        return null;
      }
    }

    has(id) { return this.items.has(id); }
    get(id) { return this.items.get(id); }
    all() { return [...this.items.values()]; }
  }

  SA.Registry = Registry;
  SA.checkFields = checkFields;
})();
