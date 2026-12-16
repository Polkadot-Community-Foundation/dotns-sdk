import { afterEach, expect, mock, spyOn, test } from "bun:test";
import {
  DOTNS_ENVIRONMENTS,
  getActiveDotnsEnvironment,
  resolveDotnsEnvironmentId,
  setActiveDotnsEnvironment,
} from "../../../src/utils/environments";
import { ENV, resolveRpc, selectDotnsEnvironment } from "../../../src/cli/env";
import { printCommandHeader } from "../../../src/cli/ui";

const SAVED_ENV = [ENV.DOTNS_ENV, ENV.STACK, ENV.RPC] as const;
const originalEnv = Object.fromEntries(SAVED_ENV.map((name) => [name, process.env[name]]));

afterEach(() => {
  mock.restore();
  for (const name of SAVED_ENV) {
    if (originalEnv[name] === undefined) delete process.env[name];
    else process.env[name] = originalEnv[name];
  }
  setActiveDotnsEnvironment("paseo-v2");
});

function clearSelection() {
  for (const name of SAVED_ENV) delete process.env[name];
}

test("defaults to devnet", async () => {
  clearSelection();

  await selectDotnsEnvironment({});
  expect(getActiveDotnsEnvironment().id).toBe("devnet");
  expect(resolveRpc()).toBe(DOTNS_ENVIRONMENTS.devnet.rpc);
});

// Built-in stacks run only from the copies bundled with the CLI.
test("selecting a bundled environment does not fetch anything", async () => {
  clearSelection();
  const fetchSpy = spyOn(globalThis, "fetch");
  await selectDotnsEnvironment({});
  await selectDotnsEnvironment({ env: "previewnet" });
  expect(fetchSpy).not.toHaveBeenCalled();
});

test("accepts friendly paseo-v2 aliases, including the stack's own name", () => {
  expect(resolveDotnsEnvironmentId("Paseo V2")).toBe("paseo-v2");
  expect(resolveDotnsEnvironmentId("v2")).toBe("paseo-v2");
  expect(resolveDotnsEnvironmentId("next")).toBe("paseo-v2");
  expect(resolveDotnsEnvironmentId("paseo-next-v2")).toBe("paseo-v2");
  expect(resolveDotnsEnvironmentId("paseo")).toBe("paseo-v2");
});

test("accepts polkadot aliases", () => {
  expect(resolveDotnsEnvironmentId("mainnet")).toBe("polkadot");
  expect(resolveDotnsEnvironmentId("Polkadot")).toBe("polkadot");
});

test("accepts devnet aliases, including the stack's own name", () => {
  expect(resolveDotnsEnvironmentId(undefined)).toBe("devnet");
  expect(resolveDotnsEnvironmentId("dev")).toBe("devnet");
  expect(resolveDotnsEnvironmentId("products-devnet")).toBe("devnet");
  expect(resolveDotnsEnvironmentId("pcf-devnet")).toBe("devnet");
});

// The devnet set was deployed through its own CREATE3 factory, so it shares no address with
// the Paseo or Polkadot books. A changed copy that moves any of these points the CLI at
// another deployment, so the expected set is pinned here.
test("devnet runs the PCF devnet address book on Paseo Asset Hub", () => {
  const devnet = DOTNS_ENVIRONMENTS.devnet;
  expect(devnet.genesisHash).toBe(
    "0xd6eec26135305a8ad257a20d003357284c8aa03d0bdb2b357ab0a22371e11ef2",
  );
  expect(devnet.contracts).toEqual({
    DOTNS_REGISTRAR: "0xc609e0c2DAB4433d55a32FB098Db8788C1956302",
    DOTNS_REGISTRAR_CONTROLLER: "0x59dcF8BfFFa7239243785C3fC336D8Bb22312e8c",
    DOTNS_REGISTRY: "0xb052E5EfC5ADEff1f21d48DEfb5169Cb394A1a73",
    DOTNS_RESOLVER: "0xFcB74C073a2d14dc65B178Bb873f4dE51318DDC2",
    DOTNS_REVERSE_RESOLVER: "0x736e067290AE71f841399575ABfc8b2BAA5Eed7E",
    DOTNS_POP_RESOLVER: "0x398912c9bb03180Ff049f0E034FE2E0024fb8406",
    DOTNS_CONTENT_RESOLVER: "0x7e75491ecfb04900EB05ee63CABA2B33900aABB5",
    STORE_FACTORY: "0x5Df012daA06cA2602DA153309C2E3A83284Cb879",
    DOTNS_RULES: "0xD5Ee34610F06f7FF4668aB4fabE2393B65a43AE7",
    DOTNS_POP_CONTROLLER: "0xC3a3EdAb753F91488fD84E6134b5b0325dc22452",
    DOTNS_NAME_ESCROW: "0xb50269322010DeeF2afb162c009Caf897971952C",
    MULTICALL3: "0x92640655c5c7ee7E42F0B5aD68D205a8A767b81C",
  });
});

test("an unknown environment points at --stack", () => {
  expect(() => resolveDotnsEnvironmentId("kusama")).toThrow(/--stack/);
});

test("each environment id runs from its bundled stack", () => {
  expect(DOTNS_ENVIRONMENTS.devnet.descriptor.id).toBe("pcf-devnet");
  expect(DOTNS_ENVIRONMENTS["paseo-v2"].descriptor.id).toBe("paseo-next-v2");
  expect(DOTNS_ENVIRONMENTS.previewnet.descriptor.id).toBe("previewnet");
  expect(DOTNS_ENVIRONMENTS.polkadot.descriptor.id).toBe("polkadot");
});

test("DOTNS_ENV selects the environment", async () => {
  clearSelection();
  process.env[ENV.DOTNS_ENV] = "paseo-v2";

  await selectDotnsEnvironment({});
  expect(getActiveDotnsEnvironment().id).toBe("paseo-v2");
  expect(resolveRpc()).toBe(DOTNS_ENVIRONMENTS["paseo-v2"].rpc);
});

test("--env takes precedence over DOTNS_ENV and DOTNS_STACK while --rpc only overrides the endpoint", async () => {
  clearSelection();
  process.env[ENV.DOTNS_ENV] = "polkadot";
  process.env[ENV.STACK] = "/nonexistent/stack.json";
  process.env[ENV.RPC] = "wss://env-rpc.example";

  await selectDotnsEnvironment({ env: "paseo-v2" });
  expect(getActiveDotnsEnvironment().id).toBe("paseo-v2");
  expect(resolveRpc("wss://cli-rpc.example")).toBe("wss://cli-rpc.example");
  expect(resolveRpc()).toBe("wss://env-rpc.example");
});

test("--stack cannot be combined with --env", async () => {
  await expect(
    selectDotnsEnvironment({ stack: "/nonexistent/stack.json", network: "polkadot" }),
  ).rejects.toThrow(/--stack .* --env/);
});

test("DOTNS_STACK and DOTNS_ENV together are rejected", async () => {
  clearSelection();
  process.env[ENV.DOTNS_ENV] = "polkadot";
  process.env[ENV.STACK] = "/nonexistent/stack.json";

  await expect(selectDotnsEnvironment({})).rejects.toThrow(/DOTNS_STACK or DOTNS_ENV/);
});

test("printCommandHeader emits one contextual line with version, action, target and network", () => {
  setActiveDotnsEnvironment("paseo-v2");
  const originalWrite = process.stderr.write.bind(process.stderr);
  let captured = "";
  process.stderr.write = ((chunk: string | Uint8Array): boolean => {
    captured += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString();
    return true;
  }) as typeof process.stderr.write;
  try {
    printCommandHeader("Escrow status", "alice.dot");
  } finally {
    process.stderr.write = originalWrite as typeof process.stderr.write;
  }
  expect(captured).toContain("dotns ");
  expect(captured).toContain("Escrow status");
  expect(captured).toContain("alice.dot");
  expect(captured).toContain("(paseo-v2)");
  expect(captured).not.toContain("═");
});
