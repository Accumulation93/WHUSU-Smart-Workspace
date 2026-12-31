const retiredEndpoint = require('../../middleware/retiredEndpoint');
const express = require('express');
const router = express.Router();

router.post('/listUserBindings', retiredEndpoint);

module.exports = router;
