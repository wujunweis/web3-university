// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

abstract contract UniversityIssued {
    address public immutable issuer = msg.sender;

    modifier onlyIssuer() {
        require(msg.sender == issuer, "Only the university can issue tokens");
        _;
    }
}

contract MockUSDC is ERC20, UniversityIssued {
    constructor() ERC20("University Test USDC", "USDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address account, uint256 amount) external onlyIssuer {
        _mint(account, amount);
    }
}

contract YDToken is ERC20, UniversityIssued {
    constructor() ERC20("University YD", "YD") {}

    function mint(address account, uint256 amount) external onlyIssuer {
        _mint(account, amount);
    }
}

contract WJWToken is ERC20, UniversityIssued {
    constructor() ERC20("University WJW", "WJW") {}

    function mint(address account, uint256 amount) external onlyIssuer {
        _mint(account, amount);
    }

    function burn(address account, uint256 amount) external onlyIssuer {
        _burn(account, amount);
    }
}

// The course ID is also its instructor's token ID. Learners get separate certificates.
contract CourseToken is ERC721, UniversityIssued {
    constructor() ERC721("WJW Course", "WJWCOURSE") {}

    function issue(address instructor, uint256 courseId) external onlyIssuer {
        _mint(instructor, courseId);
    }

    function _update(address to, uint256 tokenId, address auth) internal override returns (address) {
        require(_ownerOf(tokenId) == address(0), "Courses cannot be transferred");
        return super._update(to, tokenId, auth);
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        bytes memory metadata = abi.encodePacked(
            '{"name":"WJW Course #', Strings.toString(tokenId),
            '","description":"Instructor record for a published WJW course."}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(metadata));
    }
}

contract CourseCertificate is ERC721, UniversityIssued {
    uint256 private nextId = 1;
    mapping(uint256 tokenId => uint256 courseId) public courseOf;

    constructor() ERC721("Web3 University Certificate", "W3UC") {}

    function issue(address learner, uint256 courseId) external onlyIssuer returns (uint256 tokenId) {
        tokenId = nextId++;
        courseOf[tokenId] = courseId;
        _mint(learner, tokenId);
    }

    // A certificate always belongs to the wallet that completed the course.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address) {
        require(_ownerOf(tokenId) == address(0), "Certificates cannot be transferred");
        return super._update(to, tokenId, auth);
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        string memory course = Strings.toString(courseOf[tokenId]);
        bytes memory metadata = abi.encodePacked(
            '{"name":"Web3 University | Course #', course,
            '","description":"Certificate of completion","attributes":[{"trait_type":"Course ID","value":"',
            course, '"}]}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(metadata));
    }
}
