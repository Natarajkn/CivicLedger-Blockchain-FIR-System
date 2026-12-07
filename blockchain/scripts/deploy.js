const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log(`Deploying FIRManagement with admin account: ${deployer.address}`);

  const firManagement = await hre.ethers.deployContract("FIRManagement");
  await firManagement.waitForDeployment();

  const contractAddress = await firManagement.getAddress();
  const adminAddress = await firManagement.admin();

  console.log(`FIRManagement deployed to: ${contractAddress}`);
  console.log(`Contract admin: ${adminAddress}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
