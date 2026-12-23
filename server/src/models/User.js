const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 3 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, default: '' },
  roll: { type: String, default: '', uppercase: true, trim: true },
  department: { type: String, default: '' },
  stop: { type: String, default: '' },
  routeId: { type: String, default: '' },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['student', 'admin'], default: 'student' }
}, { timestamps: true });

userSchema.methods.toSafeJSON = function () {
  return { id: this._id.toString(), name: this.name, email: this.email, phone: this.phone,
    roll: this.roll, department: this.department, stop: this.stop, routeId: this.routeId,
    role: this.role, createdAt: this.createdAt };
};
module.exports = mongoose.model('User', userSchema);
