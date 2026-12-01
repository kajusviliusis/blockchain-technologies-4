// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

contract Marketplace {
    // galimos uzsakymo busenos
    enum OrderStatus {
        Available,
        Purchased,
        Confirmed,
        Delivered,
        Completed,
        Cancelled
    }

    // vieno uzsakymo duomenys
    struct Order {
        address buyer;
        address courier;
        OrderStatus status;
        uint256 escrowedAmount;
    }

    address public immutable seller;
    string public productName;
    uint256 public immutable price;

    Order public order;
    // kiek ETH (wei) kiekvienas dalyvis gali atsiimti
    mapping(address => uint256) public credits;

    event ProductListed(string name, uint256 price);
    event OrderPurchased(address indexed buyer, uint256 amount);
    event OrderConfirmed(address indexed courier);
    event OrderDelivered(address indexed courier);
    event OrderCompleted(address indexed buyer);
    event OrderCancelled(address indexed buyer);
    event FundsWithdrawn(address indexed recipient, uint256 amount);

    // dalyviu teisiu tikrinimas
    modifier onlySeller() {
        require(msg.sender == seller, "Only seller");
        _;
    }

    modifier onlyBuyer() {
        require(msg.sender == order.buyer, "Only buyer");
        _;
    }

    modifier onlyCourier() {
        require(msg.sender == order.courier, "Only courier");
        _;
    }

    // tikrina ar veiksmas leidziamas dabartineje busenoje
    modifier inStatus(OrderStatus expected) {
        require(order.status == expected, "Invalid order status");
        _;
    }

    // vykdomas viena karta diegiant sutarti
    constructor(string memory name, uint256 productPrice) {
        require(bytes(name).length > 0, "Product name is required");
        require(productPrice > 0, "Price must be positive");

        seller = msg.sender;
        productName = name;
        price = productPrice;
        order.status = OrderStatus.Available;

        emit ProductListed(name, productPrice);
    }
}
