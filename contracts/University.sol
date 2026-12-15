// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {CourseCertificate, CourseToken, MockUSDC, WJWToken, YDToken} from "./Tokens.sol";
import {ExchangePool} from "./ExchangePool.sol";

contract University {
    struct Course {
        address instructor;
        uint256 price;
        bytes32 metadataHash;
    }

    address public immutable authority = msg.sender;
    MockUSDC public immutable usdc = new MockUSDC();
    YDToken public immutable yd = new YDToken();
    WJWToken public immutable wjw = new WJWToken();
    CourseToken public immutable courseToken = new CourseToken();
    uint256 public constant WJW_PER_USDC_UNIT = 10 * 1e18 / 1e6;
    CourseCertificate public immutable certificate = new CourseCertificate();
    ExchangePool public immutable pool;

    mapping(uint256 id => Course) public courses;
    mapping(uint256 id => bool) public isWJW;
    mapping(uint256 id => mapping(address learner => bool)) public enrolled;
    mapping(uint256 id => mapping(address learner => uint256 tokenId)) public certificateOf;
    mapping(address => bool) public starterClaimed;
    mapping(address => bool) public publishedRewardClaimed;

    event StarterGranted(address indexed learner);
    event Published(uint256 indexed id, address indexed instructor, uint256 price, bytes32 metadataHash);
    event Purchased(uint256 indexed id, address indexed learner, address indexed instructor, uint256 price);
    event WJWMinted(address indexed account, uint256 usdcAmount, uint256 wjwAmount);
    event WJWRedeemed(address indexed account, uint256 usdcAmount, uint256 wjwAmount);
    event WJWPayment(uint256 indexed id, address indexed learner, address indexed instructor, uint256 usdcAmount, uint256 wjwAmount);
    event Completed(uint256 indexed id, address indexed learner, uint256 tokenId);

    modifier onlyAuthority() {
        require(msg.sender == authority, "Server authorization required");
        _;
    }

    constructor() {
        pool = new ExchangePool(usdc, yd);
        usdc.mint(address(pool), 1_000_000 * 1e6);
        yd.mint(address(pool), 10_000_000 * 1e18);
    }

    function airdrop(address learner) external payable onlyAuthority {
        require(learner != address(0) && msg.value == 1 ether, "Invalid starter grant");
        require(!starterClaimed[learner], "Already received starter grant");
        starterClaimed[learner] = true;
        usdc.mint(learner, 100 * 1e6);
        yd.mint(learner, 5 * 1e18);
        (bool sent,) = learner.call{value: msg.value}("");
        require(sent, "Test gas transfer failed");
        emit StarterGranted(learner);
    }

    function publish(uint256 id, uint256 price, bytes32 metadataHash) external {
        _publish(id, price, metadataHash);
    }

    function publishWJW(uint256 id, uint256 price, bytes32 metadataHash) external {
        require(price % WJW_PER_USDC_UNIT == 0, "Use up to five WJW decimals");
        _publish(id, price, metadataHash);
        isWJW[id] = true;
        courseToken.issue(msg.sender, id);
    }

    function _publish(uint256 id, uint256 price, bytes32 metadataHash) private {
        require(id > 0 && price > 0 && metadataHash != bytes32(0), "Invalid course");
        require(courses[id].instructor == address(0), "Course ID taken");
        courses[id] = Course(msg.sender, price, metadataHash);
        if (!publishedRewardClaimed[msg.sender]) {
            publishedRewardClaimed[msg.sender] = true;
            yd.mint(msg.sender, 2 * 1e18);
        }
        emit Published(id, msg.sender, price, metadataHash);
    }

    // All issued WJW is backed by test USDC held in this contract, separate from the YD pool.
    function _deposit(address recipient, uint256 usdcAmount) private returns (uint256 wjwAmount) {
        require(usdcAmount > 0, "Enter a positive amount");
        wjwAmount = usdcAmount * WJW_PER_USDC_UNIT;
        require(usdc.transferFrom(msg.sender, address(this), usdcAmount), "USDC payment failed");
        wjw.mint(recipient, wjwAmount);
    }

    function mintWJW(uint256 usdcAmount) external {
        uint256 wjwAmount = _deposit(msg.sender, usdcAmount);
        emit WJWMinted(msg.sender, usdcAmount, wjwAmount);
    }

    function redeemWJW(uint256 wjwAmount) external {
        require(wjwAmount > 0 && wjwAmount % WJW_PER_USDC_UNIT == 0, "Use up to five WJW decimals");
        uint256 usdcAmount = wjwAmount / WJW_PER_USDC_UNIT;
        wjw.burn(msg.sender, wjwAmount);
        require(usdc.transfer(msg.sender, usdcAmount), "USDC payout failed");
        emit WJWRedeemed(msg.sender, usdcAmount, wjwAmount);
    }

    function _enroll(uint256 id) private returns (Course memory course) {
        course = courses[id];
        require(course.instructor != address(0), "Unknown course");
        require(msg.sender != course.instructor, "This is your course");
        require(!enrolled[id][msg.sender], "Already enrolled");
        enrolled[id][msg.sender] = true;
    }

    function buy(uint256 id) external {
        Course memory course = _enroll(id);
        bool paid = isWJW[id]
            ? wjw.transferFrom(msg.sender, course.instructor, course.price)
            : yd.transferFrom(msg.sender, course.instructor, course.price);
        require(paid, "Payment failed");
        emit Purchased(id, msg.sender, course.instructor, course.price);
    }

    function buyWithUSDC(uint256 id) external {
        Course memory course = _enroll(id);
        require(isWJW[id], "WJW course required");
        uint256 usdcAmount = course.price / WJW_PER_USDC_UNIT;
        _deposit(course.instructor, usdcAmount);
        emit WJWPayment(id, msg.sender, course.instructor, usdcAmount, course.price);
        emit Purchased(id, msg.sender, course.instructor, course.price);
    }

    // The central server attests off-chain lesson progress. The chain enforces
    // enrollment, a single certificate, and a single reward for this wallet.
    function complete(uint256 id, address learner) external onlyAuthority {
        require(enrolled[id][learner], "Enrollment required");
        require(certificateOf[id][learner] == 0, "Already completed");
        uint256 tokenId = certificate.issue(learner, id);
        certificateOf[id][learner] = tokenId;
        yd.mint(learner, 5 * 1e18);
        emit Completed(id, learner, tokenId);
    }
}
