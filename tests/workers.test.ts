import { describe, expect, it } from "vitest";
import { createDb } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";
import { WorkerError, createWorker } from "../src/workers.js";

function freshDb() {
  const db = createDb(":memory:");
  runMigrations(db);
  return db;
}

describe("createWorker", () => {
  it("creates a worker and never returns the password or its hash", async () => {
    const worker = await createWorker(freshDb(), {
      username: "anna",
      password: "long-enough-password",
      role: "storekeeper",
    });
    expect(worker).toEqual({
      id: expect.any(Number),
      username: "anna",
      role: "storekeeper",
    });
  });

  it("refuses a password shorter than 10 characters", async () => {
    const db = freshDb();
    await expect(
      createWorker(db, { username: "anna", password: "123456789", role: "admin" }),
    ).rejects.toMatchObject({ code: "password_too_short" });
    // 10 characters is enough.
    await expect(
      createWorker(db, { username: "anna", password: "1234567890", role: "admin" }),
    ).resolves.toMatchObject({ username: "anna" });
  });

  it("refuses a taken username in any letter case", async () => {
    const db = freshDb();
    await createWorker(db, {
      username: "Anna",
      password: "long-enough-password",
      role: "admin",
    });
    const second = createWorker(db, {
      username: "aNNA",
      password: "long-enough-password",
      role: "storekeeper",
    });
    await expect(second).rejects.toBeInstanceOf(WorkerError);
    await expect(second).rejects.toMatchObject({ code: "username_taken" });
  });

  it.each(["", "   "])("refuses an empty username: %j", async (username) => {
    await expect(
      createWorker(freshDb(), {
        username,
        password: "long-enough-password",
        role: "admin",
      }),
    ).rejects.toMatchObject({ code: "invalid_username" });
  });

  it("refuses an unknown role", async () => {
    await expect(
      createWorker(freshDb(), {
        username: "anna",
        password: "long-enough-password",
        role: "boss" as never,
      }),
    ).rejects.toMatchObject({ code: "invalid_role" });
  });
});

describe("createWorker with non-ASCII usernames", () => {
  it("refuses a taken Cyrillic username in any letter case", async () => {
    const db = freshDb();
    await createWorker(db, {
      username: "Іван",
      password: "long-enough-password",
      role: "storekeeper",
    });
    await expect(
      createWorker(db, {
        username: "іВАН",
        password: "long-enough-password",
        role: "storekeeper",
      }),
    ).rejects.toMatchObject({ code: "username_taken" });
  });
});
