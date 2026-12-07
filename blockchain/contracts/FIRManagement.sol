// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title FIRManagement
 * @notice Manages immutable registration, lifecycle status tracking, and closure
 *         of First Information Reports (FIRs) using off-chain canonical SHA-256 hashes.
 * @dev Sensitive complainant and case details are intentionally kept off-chain.
 *      Only FIR identifiers, cryptographic hashes, and audit metadata are stored on-chain.
 */
contract FIRManagement {
    /// @notice Lifecycle states of an FIR record.
    enum FIRStatus {
        REGISTERED,
        UNDER_REVIEW,
        INVESTIGATION_IN_PROGRESS,
        EVIDENCE_COLLECTED,
        CHARGESHEET_FILED,
        CLOSED
    }

    /// @notice On-chain metadata and hash anchor for a single FIR.
    struct FIRRecord {
        string firId;
        bytes32 dataHash;
        FIRStatus status;
        uint256 registeredAt;
        uint256 updatedAt;
        address registeredBy;
        address updatedBy;
        bool isClosed;
        bool exists;
    }

    /// @notice Contract administrator responsible for officer role management.
    address public immutable admin;

    /// @notice Mapping of wallet addresses authorized as police officers.
    mapping(address => bool) public authorizedOfficers;

    /// @notice Mapping from unique FIR ID to its on-chain record.
    mapping(string => FIRRecord) private firRecords;

    // -------------------------------------------------------------------------
    // Custom Errors
    // -------------------------------------------------------------------------

    error UnauthorizedAdmin(address caller);
    error UnauthorizedOfficer(address caller);
    error InvalidAddress();
    error OfficerAlreadyAuthorized(address officer);
    error OfficerNotAuthorized(address officer);
    error EmptyFIRId();
    error ZeroDataHash();
    error DuplicateFIR(string firId);
    error FIRNotFound(string firId);
    error FIRAlreadyClosed(string firId);
    error InvalidStatusTransition(
        string firId,
        FIRStatus currentStatus,
        FIRStatus requestedStatus
    );

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    event OfficerAuthorized(address indexed officer, address indexed authorizedBy);
    event OfficerRevoked(address indexed officer, address indexed revokedBy);

    event FIRRegistered(
        string firId,
        bytes32 indexed dataHash,
        address indexed officer,
        uint256 timestamp
    );

    event FIRStatusUpdated(
        string firId,
        FIRStatus indexed previousStatus,
        FIRStatus indexed newStatus,
        bytes32 dataHash,
        address indexed officer,
        uint256 timestamp
    );

    event FIRClosed(
        string firId,
        bytes32 indexed finalDataHash,
        address indexed officer,
        uint256 timestamp
    );

    // -------------------------------------------------------------------------
    // Modifiers
    // -------------------------------------------------------------------------

    modifier onlyAdmin() {
        if (msg.sender != admin) {
            revert UnauthorizedAdmin(msg.sender);
        }
        _;
    }

    modifier onlyAuthorizedOfficer() {
        if (!authorizedOfficers[msg.sender]) {
            revert UnauthorizedOfficer(msg.sender);
        }
        _;
    }

    modifier validFIRInput(string calldata firId, bytes32 dataHash) {
        if (bytes(firId).length == 0) {
            revert EmptyFIRId();
        }
        if (dataHash == bytes32(0)) {
            revert ZeroDataHash();
        }
        _;
    }

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    /**
     * @notice Sets the contract deployer as the sole administrator.
     */
    constructor() {
        admin = msg.sender;
    }

    // -------------------------------------------------------------------------
    // Access Control Functions
    // -------------------------------------------------------------------------

    /**
     * @notice Grants police officer permissions to a wallet address.
     * @dev Only callable by the contract admin.
     * @param officer Wallet address of the police officer to authorize.
     */
    function authorizeOfficer(address officer) external onlyAdmin {
        if (officer == address(0)) {
            revert InvalidAddress();
        }
        if (authorizedOfficers[officer]) {
            revert OfficerAlreadyAuthorized(officer);
        }

        authorizedOfficers[officer] = true;
        emit OfficerAuthorized(officer, msg.sender);
    }

    /**
     * @notice Revokes police officer permissions from a wallet address.
     * @dev Only callable by the contract admin.
     * @param officer Wallet address of the police officer to revoke.
     */
    function revokeOfficer(address officer) external onlyAdmin {
        if (officer == address(0)) {
            revert InvalidAddress();
        }
        if (!authorizedOfficers[officer]) {
            revert OfficerNotAuthorized(officer);
        }

        authorizedOfficers[officer] = false;
        emit OfficerRevoked(officer, msg.sender);
    }

    // -------------------------------------------------------------------------
    // FIR Lifecycle Functions
    // -------------------------------------------------------------------------

    /**
     * @notice Registers a new FIR on-chain with its initial canonical SHA-256 hash.
     * @dev Only callable by an authorized police officer. Prevents empty IDs, zero hashes,
     *      and duplicate FIR registrations.
     * @param firId Unique off-chain FIR identifier.
     * @param dataHash SHA-256 hash of the canonical off-chain FIR record.
     */
    function registerFIR(
        string calldata firId,
        bytes32 dataHash
    ) external onlyAuthorizedOfficer validFIRInput(firId, dataHash) {
        if (firRecords[firId].exists) {
            revert DuplicateFIR(firId);
        }

        uint256 currentTimestamp = block.timestamp;

        firRecords[firId] = FIRRecord({
            firId: firId,
            dataHash: dataHash,
            status: FIRStatus.REGISTERED,
            registeredAt: currentTimestamp,
            updatedAt: currentTimestamp,
            registeredBy: msg.sender,
            updatedBy: msg.sender,
            isClosed: false,
            exists: true
        });

        emit FIRRegistered(firId, dataHash, msg.sender, currentTimestamp);
    }

    /**
     * @notice Advances an active FIR to the next valid lifecycle status and updates its hash.
     * @dev Only callable by an authorized police officer. Closing an FIR must use `closeFIR`.
     * @param firId Unique identifier of an existing, active FIR.
     * @param newStatus Target lifecycle status.
     * @param newDataHash Updated SHA-256 hash of the canonical off-chain FIR record.
     */
    function updateFIRStatus(
        string calldata firId,
        FIRStatus newStatus,
        bytes32 newDataHash
    ) external onlyAuthorizedOfficer validFIRInput(firId, newDataHash) {
        FIRRecord storage record = _getExistingActiveRecord(firId);

        FIRStatus currentStatus = record.status;
        if (!_isValidTransition(currentStatus, newStatus)) {
            revert InvalidStatusTransition(firId, currentStatus, newStatus);
        }

        uint256 currentTimestamp = block.timestamp;
        record.status = newStatus;
        record.dataHash = newDataHash;
        record.updatedAt = currentTimestamp;
        record.updatedBy = msg.sender;

        emit FIRStatusUpdated(
            firId,
            currentStatus,
            newStatus,
            newDataHash,
            msg.sender,
            currentTimestamp
        );
    }

    /**
     * @notice Closes an active FIR and anchors its final canonical record hash.
     * @dev Only callable by an authorized police officer for non-closed FIRs.
     * @param firId Unique identifier of an existing, active FIR.
     * @param finalDataHash Final SHA-256 hash of the canonical off-chain FIR record.
     */
    function closeFIR(
        string calldata firId,
        bytes32 finalDataHash
    ) external onlyAuthorizedOfficer validFIRInput(firId, finalDataHash) {
        FIRRecord storage record = _getExistingActiveRecord(firId);

        uint256 currentTimestamp = block.timestamp;
        record.status = FIRStatus.CLOSED;
        record.dataHash = finalDataHash;
        record.updatedAt = currentTimestamp;
        record.updatedBy = msg.sender;
        record.isClosed = true;

        emit FIRClosed(firId, finalDataHash, msg.sender, currentTimestamp);
    }

    // -------------------------------------------------------------------------
    // View Functions
    // -------------------------------------------------------------------------

    /**
     * @notice Retrieves the stored metadata and current hash of an FIR.
     * @param firId Unique identifier of the FIR to query.
     * @return id FIR ID.
     * @return dataHash Current canonical SHA-256 data hash.
     * @return status Current FIR lifecycle status.
     * @return registeredAt Timestamp when the FIR was registered.
     * @return updatedAt Timestamp of the most recent update or closure.
     * @return registeredBy Wallet address of the registering officer.
     * @return updatedBy Wallet address of the last updating officer.
     * @return isClosed Whether the FIR has been closed.
     */
    function getFIR(
        string calldata firId
    )
        external
        view
        returns (
            string memory id,
            bytes32 dataHash,
            FIRStatus status,
            uint256 registeredAt,
            uint256 updatedAt,
            address registeredBy,
            address updatedBy,
            bool isClosed
        )
    {
        if (bytes(firId).length == 0) {
            revert EmptyFIRId();
        }
        FIRRecord storage record = firRecords[firId];
        if (!record.exists) {
            revert FIRNotFound(firId);
        }

        return (
            record.firId,
            record.dataHash,
            record.status,
            record.registeredAt,
            record.updatedAt,
            record.registeredBy,
            record.updatedBy,
            record.isClosed
        );
    }

    /**
     * @notice Verifies whether a candidate SHA-256 hash matches the latest on-chain hash for an FIR.
     * @param firId Unique identifier of the FIR.
     * @param candidateHash SHA-256 hash computed from off-chain record data.
     * @return matches True if the candidate hash matches the stored hash, false otherwise.
     */
    function verifyRecordHash(
        string calldata firId,
        bytes32 candidateHash
    ) external view validFIRInput(firId, candidateHash) returns (bool matches) {
        FIRRecord storage record = firRecords[firId];
        if (!record.exists) {
            revert FIRNotFound(firId);
        }
        return record.dataHash == candidateHash;
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    /**
     * @dev Fetches an existing FIR record and ensures it has not already been closed.
     */
    function _getExistingActiveRecord(
        string calldata firId
    ) private view returns (FIRRecord storage record) {
        record = firRecords[firId];
        if (!record.exists) {
            revert FIRNotFound(firId);
        }
        if (record.isClosed || record.status == FIRStatus.CLOSED) {
            revert FIRAlreadyClosed(firId);
        }
    }

    /**
     * @dev Enforces strict sequential forward transitions across active FIR lifecycle states.
     *      Transitioning to CLOSED must happen through `closeFIR`.
     */
    function _isValidTransition(
        FIRStatus currentStatus,
        FIRStatus requestedStatus
    ) private pure returns (bool) {
        if (currentStatus == FIRStatus.REGISTERED) {
            return requestedStatus == FIRStatus.UNDER_REVIEW;
        }
        if (currentStatus == FIRStatus.UNDER_REVIEW) {
            return requestedStatus == FIRStatus.INVESTIGATION_IN_PROGRESS;
        }
        if (currentStatus == FIRStatus.INVESTIGATION_IN_PROGRESS) {
            return requestedStatus == FIRStatus.EVIDENCE_COLLECTED;
        }
        if (currentStatus == FIRStatus.EVIDENCE_COLLECTED) {
            return requestedStatus == FIRStatus.CHARGESHEET_FILED;
        }
        return false;
    }
}
