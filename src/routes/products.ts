import express, { Router } from "express";
import type { Db } from "../db/client.js";
import { createProduct, listProducts, parseNewProduct } from "../products.js";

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

  return router;
}
