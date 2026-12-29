const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("starter mocks", function () {
  it("registers and absorbs a fake utxo", async function () {
    const [deployer] = await ethers.getSigners();

    const Registry = await ethers.getContractFactory("MockUTXORegistry");
    const registry = await Registry.deploy();
    await registry.waitForDeployment();

    const Ingress = await ethers.getContractFactory("MockTradeLayerIngress");
    const ingress = await Ingress.deploy();
    await ingress.waitForDeployment();

    const txid = ethers.keccak256(ethers.toUtf8Bytes("btc tx"));
    const regTx = await registry.register(txid, 0, 100_000n, deployer.address);
    await regTx.wait();

    const utxoRef = await registry.computeRef(txid, 0);
    const absorbTx = await ingress.absorbUtxoRef(utxoRef, 100_000n, "0x1234");
    await absorbTx.wait();

    const rec = await ingress.absorbed(0);
    expect(rec.utxoRef).to.equal(utxoRef);
    expect(rec.sats).to.equal(100_000n);
  });
});

describe("Thorchain deposit adapters security guards", function () {
  it("enforces zero-address, native-asset, expiry, and zero residual router allowance", async function () {
    const [deployer, vault] = await ethers.getSigners();
    const Router = await ethers.getContractFactory("MockThorchainRouter");
    const router = await Router.deploy();
    await router.waitForDeployment();

    const Token = await ethers.getContractFactory("MockERC20");
    const token = await Token.deploy("Mock USD", "MUSD");
    await token.waitForDeployment();
    await token.mint(deployer.address, 10_000n);

    const Adapter = await ethers.getContractFactory("ThorchainDepositAdapter");
    await expect(Adapter.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(Adapter, "ZeroAddress");

    const adapter = await Adapter.deploy(await router.getAddress());
    await adapter.waitForDeployment();
    const futureExpiry = BigInt(Math.floor(Date.now() / 1000) + 3600);

    await expect(
      adapter.depositErc20(vault.address, ethers.ZeroAddress, 100n, "memo", futureExpiry)
    ).to.be.revertedWithCustomError(adapter, "UnsupportedNativeAsset");

    await expect(
      adapter.depositErc20(ethers.ZeroAddress, await token.getAddress(), 100n, "memo", futureExpiry)
    ).to.be.revertedWithCustomError(adapter, "ZeroAddress");

    await expect(
      adapter.depositErc20(vault.address, await token.getAddress(), 0n, "memo", futureExpiry)
    ).to.be.revertedWithCustomError(adapter, "ZeroAmount");

    await expect(
      adapter.depositErc20(vault.address, await token.getAddress(), 100n, "memo", 1n)
    ).to.be.revertedWithCustomError(adapter, "DepositExpired");

    await token.approve(await adapter.getAddress(), 1000n);
    await adapter.depositErc20(vault.address, await token.getAddress(), 1000n, "memo", futureExpiry);
    expect(await token.allowance(await adapter.getAddress(), await router.getAddress())).to.equal(0n);

    const TemplateAdapter = await ethers.getContractFactory("TemplateBoundThorchainDepositAdapter");
    await expect(TemplateAdapter.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(TemplateAdapter, "ZeroAddress");
    const templateAdapter = await TemplateAdapter.deploy(await router.getAddress());
    await templateAdapter.waitForDeployment();

    const templateHash = ethers.keccak256(ethers.toUtf8Bytes("template-v1"));
    const scriptCommit = ethers.keccak256(ethers.toUtf8Bytes("dest-script"));
    await expect(
      templateAdapter.depositErc20WithTemplate(
        vault.address, ethers.ZeroAddress, 500n, "SWAP:BTC.BTC", futureExpiry, templateHash, scriptCommit, 0, 1, 2, 1
      )
    ).to.be.revertedWithCustomError(templateAdapter, "UnsupportedNativeAsset");

    await token.approve(await templateAdapter.getAddress(), 500n);
    await templateAdapter.depositErc20WithTemplate(
      vault.address, await token.getAddress(), 500n, "SWAP:BTC.BTC", futureExpiry, templateHash, scriptCommit, 0, 1, 2, 1
    );
    expect(await token.allowance(await templateAdapter.getAddress(), await router.getAddress())).to.equal(0n);
  });
});
