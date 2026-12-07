const express = require("express");
const {
  submitComplaintHandler,
  getMyComplaintsHandler,
  listComplaintsHandler,
  getComplaintHandler,
  rejectComplaintHandler,
  convertComplaintToFirHandler,
} = require("../controllers/complaintController");
const {
  authenticate,
  authorizeRoles,
  requireAuthorizedOfficer,
} = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authenticate);

router.post("/", authorizeRoles("CITIZEN"), submitComplaintHandler);
router.get("/my", authorizeRoles("CITIZEN"), getMyComplaintsHandler);
router.get("/", authorizeRoles("POLICE_OFFICER", "ADMIN"), listComplaintsHandler);
router.get(
  "/:complaintId",
  authorizeRoles("CITIZEN", "POLICE_OFFICER", "ADMIN"),
  getComplaintHandler
);
router.patch(
  "/:complaintId/reject",
  authorizeRoles("POLICE_OFFICER"),
  requireAuthorizedOfficer,
  rejectComplaintHandler
);
router.post(
  "/:complaintId/convert",
  authorizeRoles("POLICE_OFFICER"),
  requireAuthorizedOfficer,
  convertComplaintToFirHandler
);

module.exports = router;
