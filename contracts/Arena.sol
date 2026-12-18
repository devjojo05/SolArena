// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

contract Arena {
    address public constant TREASURY = 0x30C33f0990F0E58f7e4845A4fEbdB75eF125C4d1;
    uint256 public constant FEE_BPS = 200;
    uint256 public constant BPS_DENOM = 10_000;
    uint256 public constant UNIT = 1 gwei;
    uint64 public constant MIN_DEPOSIT_FLOOR = 1_000_000;
    uint64 public constant EXIT_DELAY = 60;
    uint256 public constant MAX_NAME = 32;
    uint256 public constant MAX_URL = 128;

    struct Seat {
        uint64 balance;
        uint64 deposited;
        uint64 withdrawn;
        uint64 won;
        uint64 lost;
        uint32 games;
        uint64 exitRequestedAt;
        bool exists;
    }

    struct Info {
        address referee;
        bool open;
        uint64 minDeposit;
        uint64 nextNonce;
        uint64 totalBalance;
        uint64 createdAt;
        uint256 playerCount;
        string name;
        string url;
    }

    address public referee;
    bool public open;
    uint64 public minDeposit;
    uint64 public nextNonce;
    uint64 public totalBalance;
    uint64 public createdAt;
    bool private locked;
    string public name;
    string public url;
    address[] private players;
    mapping(address => Seat) private seats;

    event Deposited(address indexed player, uint64 amount);
    event Settled(uint64 indexed nonce, address indexed winner, address indexed loser, uint64 amount, uint64 fee, uint8 game, uint64 gameId);
    event CashedOut(uint64 indexed nonce, address indexed player, uint64 amount);
    event ExitRequested(address indexed player, uint64 requestedAt);
    event ForcedExit(address indexed player, uint64 amount);
    event VaultUpdated(bool open, string url);

    error VaultClosed();
    error DepositTooLow();
    error RefereeCannotPlay();
    error InvalidAmount();
    error InsufficientBalance();
    error SameSeat();
    error UnknownPlayer();
    error BadNonce();
    error ExitAlreadyRequested();
    error ExitNotRequested();
    error ExitTooEarly();
    error NothingToWithdraw();
    error NameTooLong();
    error UrlTooLong();
    error NotReferee();
    error TransferFailed();
    error Reentrancy();

    modifier onlyReferee() {
        if (msg.sender != referee) revert NotReferee();
        _;
    }

    modifier nonReentrant() {
        if (locked) revert Reentrancy();
        locked = true;
        _;
        locked = false;
    }

    constructor(uint64 minDeposit_, string memory name_, string memory url_) {
        if (minDeposit_ < MIN_DEPOSIT_FLOOR) revert DepositTooLow();
        if (bytes(name_).length > MAX_NAME) revert NameTooLong();
        if (bytes(url_).length > MAX_URL) revert UrlTooLong();
        referee = msg.sender;
        open = true;
        minDeposit = minDeposit_;
        createdAt = uint64(block.timestamp);
        name = name_;
        url = url_;
    }

    receive() external payable {
        revert InvalidAmount();
    }

    function update(bool open_, string calldata url_) external onlyReferee {
        if (bytes(url_).length > MAX_URL) revert UrlTooLong();
        open = open_;
        url = url_;
        emit VaultUpdated(open_, url_);
    }

    function deposit() external payable nonReentrant {
        if (!open) revert VaultClosed();
        if (msg.sender == referee) revert RefereeCannotPlay();
        if (msg.value % UNIT != 0 || msg.value / UNIT > type(uint64).max) revert InvalidAmount();
        uint64 amount = uint64(msg.value / UNIT);
        if (amount < minDeposit) revert DepositTooLow();
        Seat storage s = seats[msg.sender];
        if (!s.exists) {
            s.exists = true;
            players.push(msg.sender);
        }
        s.balance += amount;
        s.deposited += amount;
        s.exitRequestedAt = 0;
        totalBalance += amount;
        emit Deposited(msg.sender, amount);
    }

    function settle(uint64 nonce, address winner, address loser, uint64 amount, uint8 game, uint64 gameId) external onlyReferee nonReentrant {
        if (nonce != nextNonce) revert BadNonce();
        if (winner == loser) revert SameSeat();
        Seat storage w = seats[winner];
        Seat storage l = seats[loser];
        if (!w.exists || !l.exists) revert UnknownPlayer();
        if (amount == 0) revert InvalidAmount();
        if (l.balance < amount) revert InsufficientBalance();
        uint64 fee = uint64((uint256(amount) * FEE_BPS) / BPS_DENOM);
        uint64 gain = amount - fee;
        l.balance -= amount;
        l.lost += amount;
        l.games += 1;
        w.balance += gain;
        w.won += gain;
        w.games += 1;
        totalBalance -= fee;
        nextNonce = nonce + 1;
        emit Settled(nonce, winner, loser, amount, fee, game, gameId);
        _pay(TREASURY, fee);
    }

    function cashOut(uint64 nonce, address player, uint64 amount) external onlyReferee nonReentrant {
        if (nonce != nextNonce) revert BadNonce();
        Seat storage s = seats[player];
        if (!s.exists) revert UnknownPlayer();
        if (amount == 0) revert InvalidAmount();
        if (s.balance < amount) revert InsufficientBalance();
        s.balance -= amount;
        s.withdrawn += amount;
        if (s.balance == 0) s.exitRequestedAt = 0;
        totalBalance -= amount;
        nextNonce = nonce + 1;
        emit CashedOut(nonce, player, amount);
        _pay(player, amount);
    }

    function requestExit() external {
        Seat storage s = seats[msg.sender];
        if (s.balance == 0) revert NothingToWithdraw();
        if (s.exitRequestedAt != 0) revert ExitAlreadyRequested();
        s.exitRequestedAt = uint64(block.timestamp);
        emit ExitRequested(msg.sender, s.exitRequestedAt);
    }

    function forceExit() external nonReentrant {
        Seat storage s = seats[msg.sender];
        if (s.exitRequestedAt == 0) revert ExitNotRequested();
        if (block.timestamp < uint256(s.exitRequestedAt) + EXIT_DELAY) revert ExitTooEarly();
        uint64 amount = s.balance;
        if (amount == 0) revert NothingToWithdraw();
        s.balance = 0;
        s.withdrawn += amount;
        s.exitRequestedAt = 0;
        totalBalance -= amount;
        emit ForcedExit(msg.sender, amount);
        _pay(msg.sender, amount);
    }

    function seatOf(address player) external view returns (Seat memory) {
        return seats[player];
    }

    function playerCount() external view returns (uint256) {
        return players.length;
    }

    function getSeats(uint256 start, uint256 count) external view returns (address[] memory addrs, Seat[] memory list) {
        uint256 n = players.length;
        uint256 end = start >= n ? start : (count > n - start ? n : start + count);
        addrs = new address[](end - start);
        list = new Seat[](end - start);
        for (uint256 i = start; i < end; i++) {
            addrs[i - start] = players[i];
            list[i - start] = seats[players[i]];
        }
    }

    function info() external view returns (Info memory) {
        return Info(referee, open, minDeposit, nextNonce, totalBalance, createdAt, players.length, name, url);
    }

    function _pay(address to, uint64 amount) private {
        if (amount == 0) return;
        (bool ok, ) = to.call{value: uint256(amount) * UNIT}("");
        if (!ok) revert TransferFailed();
    }
}
