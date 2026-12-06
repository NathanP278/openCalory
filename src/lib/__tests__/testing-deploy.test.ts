// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const code = (file: string) => read(file).replace(/^\s*#.*$/gm, "").replace(/\s+#.*$/gm, "");

describe("testing instance deploy files", () => {
  it(".deploys.yml: main holds the domain, testing has its own loopback port in the testing range", () => {
    const manifest = code(".deploys.yml");
    expect(manifest).toMatch(/- name: main\n\s+branch: main\n\s+domain: opencalory\.pilarj\.cz\n/);
    expect(manifest).toMatch(/- name: testing\n\s+branch: testing\n\s+domain: opencalory\.pilarj\.cz\n\s+port: 21180\n/);
  });

  it("compose: loopback only, project-scoped volume, no production or external-service settings", () => {
    const compose = code("docker-compose.testing.yml");
    expect(compose).toContain('"127.0.0.1:${INSTANCE_PORT:?');
    expect(compose).toContain("- data:/app/data");
    expect(compose).not.toMatch(/external:|env_file|\.\/data|opencalory-web|container_name: opencalory\s*$/m);
    expect(compose).not.toMatch(/AI_|TURSO_AUTH|SYNC_ACCESS_KEY|SHORTCUT_API_KEY|TELEGRAM|SMTP|USDA|EDAMAM|FATSECRET/);
  });

  it("install.sh and update.sh are executable regular files (manage_repos refuses anything else)", () => {
    for (const file of ["install.sh", "update.sh"]) {
      expect(statSync(path.join(root, file)).mode & 0o111).not.toBe(0);
    }
  });

  it("update.sh refuses main and a foreign compose project before any docker call", () => {
    const run = (env: Record<string, string>) =>
      spawnSync("bash", [path.join(root, "update.sh")], {
        env: { ...process.env, PATH: "/usr/bin:/bin", INSTANCE_NAME: "", COMPOSE_PROJECT_NAME: "", INSTANCE_PORT: "", ...env }, // docker is not on PATH: reaching it would fail differently
        encoding: "utf8",
      });
    const main = run({ INSTANCE_NAME: "main", COMPOSE_PROJECT_NAME: "opencalory-main", INSTANCE_PORT: "1" });
    expect(main.status).toBe(1);
    expect(main.stderr).toContain("refusing to deploy instance 'main'");
    const wrongProject = run({ INSTANCE_NAME: "testing", COMPOSE_PROJECT_NAME: "opencalory", INSTANCE_PORT: "1" });
    expect(wrongProject.status).toBe(1);
    expect(wrongProject.stderr).toContain("must be exactly opencalory-testing");
    const noPort = run({ INSTANCE_NAME: "testing", COMPOSE_PROJECT_NAME: "opencalory-testing" });
    expect(noPort.status).toBe(1);
    expect(noPort.stderr).toContain("INSTANCE_PORT");
  });

  it("scripts have valid bash syntax and contain no destructive docker commands", () => {
    for (const file of ["install.sh", "update.sh"]) {
      execFileSync("bash", ["-n", path.join(root, file)]);
      expect(code(file)).not.toMatch(/\b(prune|rm|down|volume|rmi)\b/);
    }
  });

  it(".env.testing.example carries only the Basic Auth keys and the public origin", () => {
    const keys = code(".env.testing.example")
      .split("\n")
      .filter((line) => line.includes("="))
      .map((line) => line.split("=")[0]);
    expect(keys).toEqual(["BASIC_AUTH_USER", "BASIC_AUTH_PASSWORD", "OPENCALORY_PUBLIC_ORIGIN"]);
  });
});
