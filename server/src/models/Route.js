const mongoose = require('mongoose');
const routeSchema = new mongoose.Schema({
  routeId: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  color: { type: String, default: '#4f46e5' },
  startMinutes: { type: Number, min: 0, max: 1439 },
  stops: [{
    name: String, sequence: Number, etaMinutes: Number,
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 }
  }],
  active: { type: Boolean, default: true }
}, { timestamps: true });
module.exports = mongoose.model('Route', routeSchema);
