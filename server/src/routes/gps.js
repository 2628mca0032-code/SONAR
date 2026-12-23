const router = require('express').Router();
const mongoose = require('mongoose');
const Bus = require('../models/Bus');
const { protect, adminOnly } = require('../middleware/auth');

// Latest saved GPS position for every bus that has reported coordinates.
router.get('/locations/latest', protect, async (_req, res, next) => {
  try {
    const buses = await Bus.find({ status:{$in:['Active','Delayed']},routeId:{$ne:''}, latitude: { $type: 'number' }, longitude: { $type: 'number' } })
      .select('busNumber plate driver routeId status latitude longitude lastUpdated')
      .sort({ lastUpdated: -1 });
    res.json({ locations: buses.map(bus => ({
      busId: bus._id,
      busNumber: bus.busNumber,
      plate: bus.plate,
      driver: bus.driver,
      routeId: bus.routeId,
      status: bus.status,
      latitude: bus.latitude,
      longitude: bus.longitude,
      lastUpdated: bus.lastUpdated
    })) });
  } catch (error) { next(error); }
});

// Share a fresh device fix, or clear it when the operator ends sharing.
router.post('/:id/location', protect, adminOnly, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid bus ID.' });
    if (req.body.active === false) {
      const bus = await Bus.findByIdAndUpdate(req.params.id,
        { $unset: {latitude:1,longitude:1,lastUpdated:1} }, { new: true });
      if(!bus)return res.status(404).json({message:'Bus not found.'});
      return res.json({bus});
    }
    const {latitude,longitude}=req.body;
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return res.status(400).json({ message: 'Valid latitude and longitude are required.' });
    }
    const bus = await Bus.findOneAndUpdate({_id:req.params.id,status:{$in:['Active','Delayed']},
      routeId:typeof req.body.routeId==='string'&&req.body.routeId?req.body.routeId:{$ne:''}}, {
      $set: { latitude, longitude, lastUpdated: new Date() }
    }, { new: true, runValidators: true }).select('busNumber plate driver routeId status latitude longitude lastUpdated');
    if (!bus) return res.status(409).json({ message: 'This bus is not running on that route.' });
    res.json({ message: 'GPS location saved.', bus });
  } catch (error) { next(error); }
});

module.exports = router;
