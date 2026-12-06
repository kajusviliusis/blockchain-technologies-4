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
    // kiek ETH (wei) kiekvienas dalyvis gali atsiimti (panasu i Map<String, BigInteger>)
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
        // msg.sender - nurodo funkcijos iskvietejo adresa
        require(msg.sender == seller, "Only seller");
        _; // vieta kur vykdomas modifikatoriumi apgaubtas kodas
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

    // payable leidzia gauti ETH o msg.sender ir msg.value nurodo siunteja ir suma
    function purchase() external payable inStatus(OrderStatus.Available) {
        require(msg.sender != seller, "Seller cannot purchase");
        require(msg.value == price, "Incorrect payment amount");

        order.buyer = msg.sender;
        order.escrowedAmount = msg.value;
        order.status = OrderStatus.Purchased;

        emit OrderPurchased(msg.sender, msg.value);
    }

    function confirmOrder(address courier) external onlySeller inStatus(OrderStatus.Purchased) {
        require(courier != address(0), "Courier cannot be zero address");
        require(courier != seller && courier != order.buyer, "Courier must be distinct");

        order.courier = courier;
        order.status = OrderStatus.Confirmed;

        emit OrderConfirmed(courier);
    }

    function confirmDelivery() external onlyCourier inStatus(OrderStatus.Confirmed) {
        order.status = OrderStatus.Delivered;

        emit OrderDelivered(msg.sender);
    }

    function confirmReceipt() external onlyBuyer inStatus(OrderStatus.Delivered) {
        // uzrakinta suma tampa pardavejo kreditu be ETH pervedimo
        credits[seller] += order.escrowedAmount;
        order.escrowedAmount = 0;
        order.status = OrderStatus.Completed;

        emit OrderCompleted(msg.sender);
    }

    function cancelOrder() external onlyBuyer inStatus(OrderStatus.Purchased) {
        // atsaukiant uzrakinta suma tampa pirkejo kreditu
        credits[order.buyer] += order.escrowedAmount;
        order.escrowedAmount = 0;
        order.status = OrderStatus.Cancelled;

        emit OrderCancelled(msg.sender);
    }

    function withdraw() external {
        uint256 amount = credits[msg.sender];
        require(amount > 0, "No funds to withdraw");

        // nuliname kredita pries ETH pervedima
        credits[msg.sender] = 0;

        // jei pervedimas nepavyksta revert atkuria kredita
        // call grazina - bool success ir bytes data - mums reikia tik 1 reiksmes
        (bool success, ) = msg.sender.call{value: amount}("");
        require(success, "Transfer failed");

        emit FundsWithdrawn(msg.sender, amount);
    }
}
