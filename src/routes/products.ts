import express, { Router } from "express";
import type { Db } from "../db/client.js";
import {
  createProduct,
  listProducts,
  parseNewProduct,
  parseRename,
  renameProduct,
} from "../products.js";
import {
  listMovements,
  parseHistoryQuery,
  parseQuantityMilli,
  recordReceipt,
  recordWriteoff,
} from "../stock.js";

export interface ProductsOptions {
  now: () => Date;
}

export function productsRouter(db: Db, options: ProductsOptions): Router {
  const router = Router();

  router.post("/products", express.json(), (req, res) => {
    const input = parseNewProduct(req.body);
    if (!input) {
      res.status(400).json({ error: "bad_request" });
      return;
    }
    const product = createProduct(db, input, options.now);
    if (product === "sku_taken") {
      res.status(409).json({ error: "sku_taken" });
      return;
    }
    res.status(201).json(product);
  });

  router.get("/products", (_req, res) => {
    res.json(listProducts(db));
  });

  router.patch("/products/:id", express.json(), (req, res) => {
    const rawId = req.params.id;
    const id = Number(rawId);
    const name = parseRename(req.body);
    if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(id) || name === undefined) {
      res.status(400).json({ error: "bad_request" });
      return;
    }
    const product = renameProduct(db, id, name);
    if (!product) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    res.json(product);
  });

  router.post("/products/:id/receipts", express.json(), (req, res) => {
    const rawId = req.params.id;
    const id = Number(rawId);
    const quantityMilli = parseQuantityMilli(req.body);
    if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(id) || quantityMilli === undefined) {
      res.status(400).json({ error: "bad_request" });
      return;
    }
    const movement = recordReceipt(db, id, quantityMilli, req.worker!, options.now);
    if (!movement) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    res.status(201).json(movement);
  });

  router.post("/products/:id/writeoffs", express.json(), (req, res) => {
    const rawId = req.params.id;
    const id = Number(rawId);
    const quantityMilli = parseQuantityMilli(req.body);
    if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(id) || quantityMilli === undefined) {
      res.status(400).json({ error: "bad_request" });
      return;
    }
    const result = recordWriteoff(db, id, quantityMilli, req.worker!, options.now);
    if (result === "not_found") {
      res.status(404).json({ error: "not_found" });
      return;
    }
    if (result === "insufficient_stock") {
      res.status(409).json({ error: "insufficient_stock" });
      return;
    }
    res.status(201).json(result);
  });

  router.get("/products/:id/movements", (req, res) => {
    const rawId = req.params.id;
    const id = Number(rawId);
    const query = parseHistoryQuery(req.query);
    if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(id) || !query) {
      res.status(400).json({ error: "bad_request" });
      return;
    }
    const page = listMovements(db, id, query.limit, query.before);
    if (page === "not_found") {
      res.status(404).json({ error: "not_found" });
      return;
    }
    res.json(page);
  });

  return router;
}
