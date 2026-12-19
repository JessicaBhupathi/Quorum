import pandas as pd
from pathlib import Path

BASE = Path("data/tco")
frames = []

# 1. CARS: combine model, variant and price information
prices = pd.read_parquet(BASE / "car/prices.parquet")
prices = prices.dropna(subset=["ex_showroom_inr"])
prices = prices[prices["ex_showroom_inr"] > 0]

cars = (
    prices.groupby(["model_name", "variant_name"], dropna=False)
    ["ex_showroom_inr"].median().reset_index()
)
cars["product_name"] = (
    cars["model_name"].fillna("").astype(str) + " " +
    cars["variant_name"].fillna("").astype(str)
).str.strip()
cars["category"] = "Car"
cars["original_price"] = cars["ex_showroom_inr"]
frames.append(cars[["product_name", "category", "original_price"]])

# 2. BIKES
bike = pd.read_parquet(BASE / "bike/bike_models.parquet")
bike["product_name"] = bike["brand"].fillna("").astype(str) + " " + bike["model_name"].fillna("").astype(str)
bike["category"] = "Bike"
bike["original_price"] = bike["current_price_inr"].fillna(bike["mrp_inr"])
frames.append(bike[["product_name", "category", "original_price"]])

# 3. TVs
tv = pd.read_parquet(BASE / "tv/tv_models.parquet")
tv["product_name"] = tv["brand"].fillna("").astype(str) + " " + tv["model_name"].fillna("").astype(str)
tv["category"] = "Television"
tv["original_price"] = tv["current_price_inr"].fillna(tv["mrp_inr"])
frames.append(tv[["product_name", "category", "original_price"]])

# 4. REFRIGERATORS
fridge = pd.read_parquet(BASE / "fridge/fridge_models.parquet")
fridge["product_name"] = fridge["brand"].fillna("").astype(str) + " " + fridge["model_name"].fillna("").astype(str)
fridge["category"] = "Refrigerator"
fridge["original_price"] = fridge["current_price_inr"].fillna(fridge["mrp_inr"])
frames.append(fridge[["product_name", "category", "original_price"]])

# 5. WASHING MACHINES
washing = pd.read_parquet(BASE / "washing_machine/washing_machine_models.parquet")
washing["product_name"] = washing["brand"].fillna("").astype(str) + " " + washing["model_name"].fillna("").astype(str)
washing["category"] = "Washing Machine"
washing["original_price"] = washing["current_price_inr"].fillna(washing["mrp_inr"])
frames.append(washing[["product_name", "category", "original_price"]])

# Combine and clean
products = pd.concat(frames, ignore_index=True)
products["product_name"] = (
    products["product_name"].astype(str).str.replace(r"\s+", " ", regex=True).str.strip()
)
products["original_price"] = pd.to_numeric(products["original_price"], errors="coerce")

products = products[
    products["product_name"].ne("") &
    products["original_price"].notna() &
    products["original_price"].gt(0)
]

products = products.drop_duplicates(
    subset=["product_name", "category"], keep="first"
).reset_index(drop=True)

products.to_csv(BASE / "standardized_products.csv", index=False)

print("\nPRODUCT PREPARATION COMPLETE")
print("TOTAL PRODUCTS:", len(products))
print("\nCATEGORY COUNTS:")
print(products.groupby("category").size())
print("\nSAMPLE RECORDS:")
print(products.head(10).to_string(index=False))
print("\nSAVED: data/tco/standardized_products.csv")
