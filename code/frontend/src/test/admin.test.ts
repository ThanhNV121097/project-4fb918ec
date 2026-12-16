import { afterEach, describe, expect, it, vi } from "vitest";
import {
  blank, columnsFromFields, fieldsOf, labelOf, missing, titleOf, type FieldSpec,
} from "../components/admin/fields";
import { deleteRow, newId, saveRow } from "../components/admin/store";
import { collections, schema, setCollection, type Row } from "../data";

// THE MANAGEMENT SCREENS' ONE PIECE OF LOGIC.
//
// Everything else in src/components/admin is markup, which the free walk and
// a reviewer can see. These four functions are what a screen DERIVES — the
// columns, the form, what is refused on save, which row a write lands on —
// and they are invisible: a wrong one ships a CMS that looks finished and
// edits the wrong record.
describe("the fields a management screen derives", () => {
  it("names a field a person can read", () => {
    expect(labelOf("created_at")).toBe("Created at");
    expect(labelOf("fullName")).toBe("Full name");
  });

  it("draws for a collection the schema does not describe", () => {
    // The scaffold ships schema.json with no collections at all, and a page
    // written before its data exists must still render rather than throw.
    expect(fieldsOf("nothing-here")).toEqual([]);
    expect(columnsFromFields([])).toEqual([]);
  });

  it("keeps long text out of the table and numbers to the right", () => {
    const fields: FieldSpec[] = [
      { key: "name", label: "Name", type: "text" },
      { key: "story", label: "Story", type: "longtext" },
      { key: "price", label: "Price", type: "price" },
    ];
    const cols = columnsFromFields(fields);
    expect(cols.map((c) => c.key)).toEqual(["name", "price"]);
    expect(cols.find((c) => c.key === "price")?.align).toBe("right");
  });

  it("refuses a required field that is empty, and only that", () => {
    const fields: FieldSpec[] = [
      { key: "name", label: "Name", type: "text", required: true },
      { key: "note", label: "Note", type: "text" },
      { key: "live", label: "Live", type: "bool", required: true },
    ];
    const values = blank(fields);
    // A false toggle is an answer, not an absence: only the text is missing.
    expect(Object.keys(missing(fields, values))).toEqual(["name"]);
    expect(missing(fields, { ...values, name: "Trà sen" })).toEqual({});
  });

  it("calls a record by its own name", () => {
    expect(titleOf({ id: "p1", name: "Nhà Gốm" })).toBe("Nhà Gốm");
    expect(titleOf({ id: "p1" })).toBe("p1");
    expect(titleOf(undefined)).toBe("");
  });
});

describe("what Save and Delete ask of the server", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  const reply = (status: number, body?: unknown) =>
    vi.fn().mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }));

  it("changes a record with a PUT of the whole record, session included", async () => {
    const fetchMock = reply(200, { id: "b", name: "Second, edited", updated_at: "2026-12-16T10:00:00+07:00" });
    vi.stubGlobal("fetch", fetchMock);
    const saved = await saveRow("things", { id: "b", name: "Second, edited" });
    expect(saved.updated_at).toBe("2026-12-16T10:00:00+07:00");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/things/b");
    expect(init).toMatchObject({ method: "PUT", credentials: "include", body: JSON.stringify({ id: "b", name: "Second, edited" }) });
  });

  it("adds a record with a POST that carries no id, and gets the server's", async () => {
    const fetchMock = reply(201, { id: "fourth", name: "Fourth" });
    vi.stubGlobal("fetch", fetchMock);
    const saved = await saveRow("things", { id: "", name: "Fourth" });
    expect(saved.id).toBe("fourth");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/things");
    expect(init).toMatchObject({ method: "POST", body: JSON.stringify({ name: "Fourth" }) });
  });

  it("removes exactly the record asked for", async () => {
    const fetchMock = reply(204);
    vi.stubGlobal("fetch", fetchMock);
    await deleteRow("things", "b");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/things/b");
    expect(init).toMatchObject({ method: "DELETE", credentials: "include" });
  });

  it("throws the server's own words when a write is refused", async () => {
    vi.stubGlobal("fetch", reply(422, { error: { code: "VALIDATION_FAILED", message: "Some values are not valid.",
      details: [{ field: "name", code: "TOO_LONG", message: "Name is longer than 60 characters." }] } }));
    await expect(saveRow("things", { id: "b", name: "x" })).rejects.toThrow("Name is longer than 60 characters.");
  });

  it("says so when the server cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("failed to fetch")));
    await expect(deleteRow("things", "b")).rejects.toThrow("The server could not be reached.");
  });

  it("never gives two records the same id", () => {
    expect(newId("things")).not.toBe(newId("things"));
  });
});

describe("the records a screen reads by name", () => {
  it("are the ones the Studio or a test set, without asking the server", () => {
    const rows: Row[] = [{ id: "a", name: "First" }];
    setCollection("things", rows);
    expect(collections().things).toEqual(rows);
  });
});

// WHAT A FIELD IS, READ OFF ITS ROWS.
//
// The form run bd4d1058 shipped: "Status" as a box to type `live` into,
// "Photograph" as a box holding a file path, "Backdrop colour" as a box
// holding `var(--swatch-2)`. Each of those is decidable from the data, and
// these are the rows that form was drawn from, in miniature.
describe("a field read for what it is", () => {
  const rows: Row[] = Array.from({ length: 8 }, (_, i) => ({
    id: `p${i}`,
    name: `Garment ${i}`,
    image: `/images/products-${i}.jpg`,
    status: i % 3 === 0 ? "draft" : "live",
    backdrop: `var(--swatch-${(i % 4) + 1})`,
    fabric: `A fabric nobody else has, number ${i}`,
  }));

  const specs = () => {
    schema.collections.garments = {
      fields: [
        { key: "name", type: "text" },
        { key: "image", type: "text" },
        { key: "status", type: "text" },
        { key: "backdrop", type: "text" },
        { key: "fabric", type: "text" },
        { key: "swatch", type: "text", hidden: true },
        { key: "size", type: "text", options: ["s", ["m", "Medium"]] },
      ],
    };
    setCollection("garments", rows);
    return fieldsOf("garments");
  };

  it("makes a choice of a text field whose rows share a few values", () => {
    const status = specs().find((f) => f.key === "status");
    expect(status?.options?.map(([v]) => v).sort()).toEqual(["draft", "live"]);
    // A field with a different value on every row is not a choice.
    expect(specs().find((f) => f.key === "name")?.options).toBeUndefined();
    expect(specs().find((f) => f.key === "fabric")?.options).toBeUndefined();
  });

  it("sees that a column of image paths is a picture", () => {
    expect(specs().find((f) => f.key === "image")?.type).toBe("image");
  });

  it("leaves the design's own plumbing off the form", () => {
    const keys = specs().map((f) => f.key);
    expect(keys).not.toContain("backdrop"); // every value is var(--…)
    expect(keys).not.toContain("swatch"); // the schema said hidden
  });

  it("shows a moment and a worked-out total, and never asks for them to be typed", () => {
    schema.collections.orders = {
      fields: [
        { key: "placed_at", type: "text", label: "Placed" },
        { key: "total", type: "price", readonly: true, required: true },
        { key: "note", type: "text" },
      ],
    };
    setCollection("orders", [
      { id: "o1", placed_at: "2026-12-15T07:21:53+07:00", total: 820000, note: "Engrave AN" },
      { id: "o2", placed_at: "2026-12-14T19:02:11+07:00", total: 410000, note: "" },
    ]);
    const fields = fieldsOf("orders");
    const placed = fields.find((f) => f.key === "placed_at");
    expect(placed).toMatchObject({ type: "datetime", readonly: true });
    expect(fields.find((f) => f.key === "total")?.readonly).toBe(true);
    expect(fields.find((f) => f.key === "note")?.readonly).toBeFalsy();
    // A required field nobody can type into is not a field the save refuses.
    expect(missing(fields, { note: "x" })).toEqual({});
  });

  it("believes the schema when it names the choices", () => {
    expect(specs().find((f) => f.key === "size")?.options).toEqual([["s", "S"], ["m", "Medium"]]);
  });
});
