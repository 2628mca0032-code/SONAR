const mongoose = require('mongoose');
const busSchema = new mongoose.Schema({
  busNumber: { type: String, required: true, unique: true, trim: true },
  plate: { type: String, required: true, trim: true },
  driver: { type: String, default: '' },
  capacity: { type: Number, default: 50, min: 1 },
  occupancy: { type: Number, default: 0, min: 0 },
  routeId: { type: String, default: '' },
  status: { type: String, enum: ['Active', 'Delayed', 'Out of Service', 'Available'], default: 'Active' },
  revision: {type:Number,default:0},
  replacementFor: {type:String,default:''},
  serviceAt: Date,
  serviceNote: {type:String,maxlength:180,default:''},
  delayMinutes: {type:Number,min:0,max:720,default:0},
  latitude: Number,
  longitude: Number,
  lastUpdated: Date
}, { timestamps: true });
module.exports = mongoose.model('Bus', busSchema);
