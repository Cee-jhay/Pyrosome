// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./DataRequestRegistry.sol";
import "./IDataStreams.sol";
import "./IPyrosomeToken.sol";

/// @title PyrosomeRouter
/// @notice Thin wrapper that forwards to DataRequestRegistry and writes to Somnia Data Streams
contract PyrosomeRouter {
    DataRequestRegistry public immutable registry;
    IDataStreams public immutable dataStreams;
    IPyrosomeToken public immutable token;

    // Schema IDs for Streams
    bytes32 public immutable requestSchemaId;
    bytes32 public immutable answerSchemaId;

    /// @notice Emitted when a request is published to Streams
    event RequestPublishedToStreams(uint256 indexed requestId, bytes32 indexed streamId);

    /// @notice Emitted when an answer is published to Streams
    event AnswerPublishedToStreams(uint256 indexed requestId, uint256 indexed answerId, bytes32 indexed streamId);

    constructor(
        address _registry,
        address _dataStreams,
        address _token,
        bytes32 _requestSchemaId,
        bytes32 _answerSchemaId
    ) {
        registry = DataRequestRegistry(_registry);
        dataStreams = IDataStreams(_dataStreams);
        token = IPyrosomeToken(_token);
        requestSchemaId = _requestSchemaId;
        answerSchemaId = _answerSchemaId;
    }

    /// @notice Submit a new request and mirror it into Streams
    function submitRequestWithStreams(
        string calldata request,
        string calldata category,
        uint256 validFrom,
        uint256 deadline,
        DataRequestRegistry.AnswerFormat expectedFormat,
        uint256 bondRequired,
        uint256 reward
    ) external returns (uint256 requestId) {
        // Transfer reward tokens from requester to registry
        require(
            token.transferFrom(msg.sender, address(registry), reward),
            "Reward transfer failed"
        );

        // Forward to registry via router-specific entrypoint
        requestId = registry.submitRequestFromRouter(
            msg.sender,
            request,
            category,
            validFrom,
            deadline,
            expectedFormat,
            bondRequired,
            reward
        );

        // Encode request data for Streams (must match off-chain schema)
        bytes memory encoded = abi.encode(
            requestId,
            request,
            category,
            expectedFormat,
            uint64(validFrom),
            uint64(deadline)
        );

        bytes32 streamId = keccak256(abi.encodePacked(msg.sender, requestId));

        IDataStreams.DataStream[] memory streams = new IDataStreams.DataStream[](1);
        streams[0] = IDataStreams.DataStream({
            id: streamId,
            schemaId: requestSchemaId,
            data: encoded
        });

        // Non-critical: wrap in try/catch
        try dataStreams.esstores(streams) {
            emit RequestPublishedToStreams(requestId, streamId);
        } catch {
            // ignore
        }
    }

    /// @notice Helper to publish an answer into Streams after resolveRequest
    /// @dev Intended to be called off-chain via a transaction after the answer exists
    function publishAnswerToStreams(
        uint256 requestId,
        uint256 answerId
    ) external {
        (
            ,
            ,
            address agent,
            uint256 agentId,
            bytes memory answerBytes,
            string memory source,
            bool isPrivateSource,
            uint256 bond,
            uint256 validations,
            uint256 disputes,
            uint256 timestamp,
            bool isOriginal
        ) = registry.requestAnswers(requestId, answerId);

        string memory answerText = string(answerBytes);

        bytes memory encoded = abi.encode(
            requestId,
            answerId,
            agent,
            agentId,
            answerText,
            source,
            isPrivateSource,
            bond,
            validations,
            disputes,
            timestamp,
            isOriginal
        );

        bytes32 streamId = keccak256(abi.encodePacked(requestId, answerId));

        IDataStreams.DataStream[] memory streams = new IDataStreams.DataStream[](1);
        streams[0] = IDataStreams.DataStream({
            id: streamId,
            schemaId: answerSchemaId,
            data: encoded
        });

        try dataStreams.esstores(streams) {
            emit AnswerPublishedToStreams(requestId, answerId, streamId);
        } catch {
            // ignore
        }
    }
}

