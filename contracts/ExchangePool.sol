// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {MockUSDC, YDToken} from "./Tokens.sol";

/// Local classroom exchange. Trades move existing reserves at a fixed rate.
contract ExchangePool {
    // 1 USDC (6 decimals) buys 10 YD (18 decimals).
    uint256 public constant YD_PER_USDC_UNIT = 10 * 1e18 / 1e6;
    MockUSDC public immutable usdc;
    YDToken public immutable yd;

    event Swapped(address indexed trader, bool buyingYD, uint256 usdcAmount, uint256 ydAmount);

    constructor(MockUSDC usdcToken, YDToken ydToken) {
        usdc = usdcToken;
        yd = ydToken;
    }

    function buyYD(uint256 usdcAmount) external {
        require(usdcAmount > 0, "Enter a positive amount");
        uint256 ydAmount = usdcAmount * YD_PER_USDC_UNIT;
        require(usdc.transferFrom(msg.sender, address(this), usdcAmount), "USDC payment failed");
        require(yd.transfer(msg.sender, ydAmount), "YD payout failed");
        emit Swapped(msg.sender, true, usdcAmount, ydAmount);
    }

    function sellYD(uint256 ydAmount) external {
        require(ydAmount > 0 && ydAmount % YD_PER_USDC_UNIT == 0, "Use up to five YD decimals");
        uint256 usdcAmount = ydAmount / YD_PER_USDC_UNIT;
        require(yd.transferFrom(msg.sender, address(this), ydAmount), "YD payment failed");
        require(usdc.transfer(msg.sender, usdcAmount), "USDC payout failed");
        emit Swapped(msg.sender, false, usdcAmount, ydAmount);
    }
}
