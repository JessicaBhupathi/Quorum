import pandas as pd

df = pd.read_csv("data/tco/standardized_products.csv")

print("TOTAL:", len(df))
print("\nMISSING VALUES:")
print(df.isnull().sum())

print("\nPRICE SUMMARY BY CATEGORY:")
print(df.groupby("category")["original_price"].describe().round(2))

print("\nLOWEST 5 PRICES:")
print(df.nsmallest(5, "original_price").to_string(index=False))

print("\nHIGHEST 5 PRICES:")
print(df.nlargest(5, "original_price").to_string(index=False))

print("\nDUPLICATES:", df.duplicated(["product_name", "category"]).sum())
