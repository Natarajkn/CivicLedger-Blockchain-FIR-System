const express = require("express");
const {
  getMyFirs,
  getFirStatus,
  registerDirectFirHandler,
  confirmFirRegistrationHandler,
  prepareStatusUpdateHandler,
  confirmStatusUpdateHandler,
  prepareClosureHandler,
  confirmClosureHandler,
  listFirsHandler,
  getFirDetailsHandler,
  verifyFirIntegrityHandler,
} = require("../controllers/firController");
const {
  authenticate,
  authorizeRoles,
  requireAuthorizedOfficer,
} = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authenticate);

router.get("/my", authorizeRoles("CITIZEN"), getMyFirs);
router.get("/", authorizeRoles("POLICE_OFFICER", "ADMIN"), listFirsHandler);
router.post(
  "/",
  authorizeRoles("POLICE_OFFICER"),
  requireAuthorizedOfficer,
  registerDirectFirHandler
);

router.get(
  "/:firId/status",
  authorizeRoles("CITIZEN", "POLICE_OFFICER", "ADMIN"),
  getFirStatus
);
router.get(
  "/:firId/verify",
  authorizeRoles("CITIZEN", "POLICE_OFFICER", "ADMIN"),
  verifyFirIntegrityHandler
);
router.get(
  "/:firId",
  authorizeRoles("CITIZEN", "POLICE_OFFICER", "ADMIN"),
  getFirDetailsHandler
);

router.post(
  "/:firId/confirm-registration",
  authorizeRoles("POLICE_OFFICER"),
  requireAuthorizedOfficer,
  confirmFirRegistrationHandler
);
router.post(
  "/:firId/status/prepare",
  authorizeRoles("POLICE_OFFICER"),
  requireAuthorizedOfficer,
  prepareStatusUpdateHandler
);
router.post(
  "/:firId/status/confirm",
  authorizeRoles("POLICE_OFFICER"),
  requireAuthorizedOfficer,
  confirmStatusUpdateHandler
);
router.post(
  "/:firId/close/prepare",
  authorizeRoles("POLICE_OFFICER"),
  requireAuthorizedOfficer,
  prepareClosureHandler
);
router.post(
  "/:firId/close/confirm",
  authorizeRoles("POLICE_OFFICER"),
  requireAuthorizedOfficer,
  confirmClosureHandler
);

module.exports = router;
