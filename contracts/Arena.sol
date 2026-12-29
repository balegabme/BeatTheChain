// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// Worthless test token. Only the arena can create it.
contract TestToken {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    address public immutable arena = msg.sender;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(string memory n, string memory s) { name = n; symbol = s; }

    function mint(address to, uint256 v) external {
        require(msg.sender == arena, "only arena");
        totalSupply += v;
        balanceOf[to] += v;
        emit Transfer(address(0), to, v);
    }
    /// Arena.join() uses this so a player needs one setup transaction instead of three.
    function approveFor(address owner, uint256 v) external {
        require(msg.sender == arena, "only arena");
        allowance[owner][arena] = v;
        emit Approval(owner, arena, v);
    }
    function approve(address spender, uint256 v) external returns (bool) {
        allowance[msg.sender][spender] = v;
        emit Approval(msg.sender, spender, v);
        return true;
    }
    function transfer(address to, uint256 v) external returns (bool) { _move(msg.sender, to, v); return true; }
    function transferFrom(address from, address to, uint256 v) external returns (bool) {
        uint256 a = allowance[from][msg.sender];
        if (a != type(uint256).max) allowance[from][msg.sender] = a - v;
        _move(from, to, v);
        return true;
    }
    function _move(address from, address to, uint256 v) private {
        balanceOf[from] -= v;
        balanceOf[to] += v;
        emit Transfer(from, to, v);
    }
}

/// The transactions people make every day, for testnets: a game move, a token swap and an NFT mint.
/// It holds no real money and has no owner.
contract Arena {
    struct Player { uint32 hp; uint32 xp; uint32 kills; uint32 moves; uint64 lastBlock; bool joined; }

    string public constant name = "Beat the chain test NFT";
    string public constant symbol = "BTCHAIN";
    /// Joined at deployment, so anyone can estimate the gas of an action before joining.
    address public constant DEMO = 0x00000000000000000000000000000000DeaDBeef;

    TestToken public immutable gold;
    TestToken public immutable gems;
    uint256 public goldReserve;
    uint256 public gemsReserve;
    mapping(address => Player) public players;
    mapping(uint256 => address) public ownerOf;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => bool)) public isApprovedForAll;
    mapping(uint256 => address) public getApproved;
    uint256 public nextId = 1;

    event Attack(address indexed player, uint256 damage, uint256 monsterHp, uint256 xp);
    event Swap(address indexed player, bool goldIn, uint256 amountIn, uint256 amountOut);
    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Approval(address indexed owner, address indexed spender, uint256 indexed tokenId);
    event ApprovalForAll(address indexed owner, address indexed operator, bool approved);

    constructor() {
        gold = new TestToken("Test Gold", "tGOLD");
        gems = new TestToken("Test Gems", "tGEMS");
        goldReserve = gemsReserve = 1_000_000_000 ether;
        gold.mint(address(this), goldReserve);
        gems.mint(address(this), gemsReserve);
        _join(DEMO);
    }

    /// Setup before a race, once per wallet: a character, some tokens to trade and a first NFT.
    function join() external { _join(msg.sender); }
    function _join(address p) private {
        require(!players[p].joined, "joined");
        players[p] = Player(100, 0, 0, 0, uint64(block.number), true);
        gold.mint(p, 1000 ether);
        gems.mint(p, 1000 ether);
        gold.approveFor(p, type(uint256).max);
        gems.approveFor(p, type(uint256).max);
        _mint(p);
    }

    /// Game move: hit the monster in front of you. A new one appears when it dies.
    function attack() external {
        Player memory p = players[msg.sender];
        require(p.joined, "join first");
        uint32 damage = 10 + uint32(uint256(keccak256(abi.encode(blockhash(block.number - 1), msg.sender, p.moves))) % 20);
        p.moves++;
        p.xp += damage;
        if (damage >= p.hp) { p.kills++; p.hp = 100 + p.kills; } else { p.hp -= damage; }
        p.lastBlock = uint64(block.number);
        players[msg.sender] = p;
        emit Attack(msg.sender, damage, p.hp, p.xp);
    }

    /// Swap against a constant product pool with a 0.3% fee, like Uniswap V2.
    function swap(bool goldIn, uint256 amountIn, uint256 minOut) external returns (uint256 out) {
        (uint256 rIn, uint256 rOut) = goldIn ? (goldReserve, gemsReserve) : (gemsReserve, goldReserve);
        uint256 afterFee = amountIn * 997;
        out = afterFee * rOut / (rIn * 1000 + afterFee);
        require(out > 0 && out >= minOut, "too little out");
        (TestToken a, TestToken b) = goldIn ? (gold, gems) : (gems, gold);
        a.transferFrom(msg.sender, address(this), amountIn);
        b.transfer(msg.sender, out);
        (goldReserve, gemsReserve) = goldIn ? (rIn + amountIn, rOut - out) : (rOut - out, rIn + amountIn);
        emit Swap(msg.sender, goldIn, amountIn, out);
    }

    function mint() external returns (uint256) { return _mint(msg.sender); }
    function _mint(address to) private returns (uint256 id) {
        id = nextId++;
        ownerOf[id] = to;
        balanceOf[to]++;
        emit Transfer(address(0), to, id);
    }

    function approve(address spender, uint256 id) external {
        address o = ownerOf[id];
        require(msg.sender == o || isApprovedForAll[o][msg.sender], "not allowed");
        getApproved[id] = spender;
        emit Approval(o, spender, id);
    }
    function setApprovalForAll(address op, bool ok) external {
        isApprovedForAll[msg.sender][op] = ok;
        emit ApprovalForAll(msg.sender, op, ok);
    }
    function transferFrom(address from, address to, uint256 id) public {
        require(from == ownerOf[id] && to != address(0), "bad transfer");
        require(msg.sender == from || isApprovedForAll[from][msg.sender] || msg.sender == getApproved[id], "not allowed");
        delete getApproved[id];
        balanceOf[from]--;
        balanceOf[to]++;
        ownerOf[id] = to;
        emit Transfer(from, to, id);
    }
    function safeTransferFrom(address from, address to, uint256 id) external { safeTransferFrom(from, to, id, ""); }
    function safeTransferFrom(address from, address to, uint256 id, bytes memory data) public {
        transferFrom(from, to, id);
        if (to.code.length > 0) {
            (bool ok, bytes memory r) = to.call(abi.encodeWithSignature("onERC721Received(address,address,uint256,bytes)", msg.sender, from, id, data));
            require(ok && r.length >= 32 && abi.decode(r, (bytes32)) == bytes32(bytes4(0x150b7a02)), "not a receiver");
        }
    }
    function tokenURI(uint256 id) external view returns (string memory) {
        require(ownerOf[id] != address(0), "no such NFT");
        return 'data:application/json,{"name":"Beat the chain test NFT"}';
    }
    function supportsInterface(bytes4 i) external pure returns (bool) { return i == 0x01ffc9a7 || i == 0x80ac58cd || i == 0x5b5e139f; }
}
