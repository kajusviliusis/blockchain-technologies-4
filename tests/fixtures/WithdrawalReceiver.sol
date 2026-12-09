// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

interface IMarketplace {
    function purchase() external payable;
    function cancelOrder() external;
    function withdraw() external;
    function credits(address account) external view returns (uint256);
}

// testuojame ETH gavimo klaida ir pakartotini atsiemima
contract WithdrawalReceiver {
    IMarketplace public immutable marketplace;
    bool public rejectEther;
    bool public reenter;
    bool public reentryAttempted;
    bool public reentryRejected;
    uint256 public creditBeforeReentry;

    constructor(address marketplaceAddress) {
        marketplace = IMarketplace(marketplaceAddress);
    }

    function purchase() external payable {
        marketplace.purchase{value: msg.value}();
    }

    function cancelOrder() external {
        marketplace.cancelOrder();
    }

    function withdraw() external {
        marketplace.withdraw();
    }

    function setRejectEther(bool value) external {
        rejectEther = value;
    }

    function setReenter(bool value) external {
        reenter = value;
    }

    receive() external payable {
        // atmetus ETH pagrindine transakcija turi atkurti kredita
        require(!rejectEther, "Receiver rejected ETH");
        if (reenter) {
            // antras atsiemimas turi nepavykti nes kreditas jau nunulintas
            creditBeforeReentry = marketplace.credits(address(this));
            reentryAttempted = true;
            (bool success, ) = address(marketplace).call(abi.encodeWithSignature("withdraw()"));
            reentryRejected = !success;
        }
    }
}
