import test from "node:test";
import assert from "node:assert/strict";
import { mentions } from "../e2e-live/mentions.ts";

const amount = "1234";
const word = (BigInt(amount) * 1_000_000n).toString(16).padStart(64, "0");

test("finds the amount as a plain number, grouped, and with a zero fraction", () => {
  for (const text of ["Contributed 1234", "Contributed 1,234", "1234.0 cUSD", '{"value":"1234"}', "x 1234."]) {
    assert.equal(mentions(text, amount), true, text);
  }
});

test("finds it in 6-decimal units and as hex", () => {
  assert.equal(mentions("amount 1234000000", amount), true);
  assert.equal(mentions("value 0x498d5880", amount), true);
  assert.equal(mentions(`0x${"0".repeat(64)}${word}${"0".repeat(64)}`, amount), true, "a word in the middle of ABI data");
});

test("does not find it inside a larger number", () => {
  for (const text of ["1,234,567", "12,345", "1234.5", "a1234", "1234abc", "total 21,234"]) {
    assert.equal(mentions(text, amount), false, text);
  }
});

test("a three-digit amount is not found inside a grouped number", () => {
  assert.equal(mentions("supply 12,980,555", "980"), false);
  assert.equal(mentions("supply 980 tokens", "980"), true);
});

test("an absent amount is not found", () => {
  assert.equal(mentions("Contributed 1010", amount), false);
});
