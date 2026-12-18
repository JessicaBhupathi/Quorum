
import json
import urllib.request
import urllib.error
from getpass import getpass

BASE_URL = "http://127.0.0.1:5000"


def request_api(path, token=None, method="GET", data=None):
    headers = {"Content-Type": "application/json"}

    if token:
        headers["Authorization"] = f"Bearer {token}"

    body = json.dumps(data).encode() if data is not None else None

    req = urllib.request.Request(
        BASE_URL + path,
        data=body,
        headers=headers,
        method=method
    )

    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            result = response.read().decode()
            return response.status, json.loads(result) if result else None

    except urllib.error.HTTPError as error:
        return error.code, error.read().decode()

    except Exception as error:
        return None, str(error)


def login(role):
    print(f"\n--- {role.upper()} LOGIN ---")
    email = input("Email (press Enter to skip): ").strip()

    if not email:
        print("Skipped.")
        return None

    password = getpass("Password: ")

    status, result = request_api(
        "/api/auth/login",
        method="POST",
        data={"email": email, "password": password}
    )

    if status == 200 and isinstance(result, dict):
        print("Login: SUCCESS")
        return result.get("access_token")

    print(f"Login: FAILED (HTTP {status})")
    print(result)
    return None


def test_endpoints(role, token, endpoints):
    print(f"\n========== {role.upper()} API TESTS ==========")

    for path in endpoints:
        status, result = request_api(path, token)

        if status == 200:
            count = len(result) if isinstance(result, list) else "-"
            print(f"PASS  {path} | HTTP {status} | Records: {count}")
        else:
            print(f"FAIL  {path} | HTTP {status}")
            print(f"      {result}")


def main():
    print("QUORUM BACKEND API TEST")
    print("=======================")

    status, result = request_api("/")

    if status != 200:
        print("Backend is not responding. Start the server first.")
        print(result)
        return

    print("Backend connection: SUCCESS")

    buyer_token = login("buyer")
    dealer_token = login("dealer")
    admin_token = login("admin")

    if buyer_token:
        test_endpoints("buyer", buyer_token, [
            "/api/buyer/products",
            "/api/buyer/pools",
            "/api/buyer/joined-pools",
            "/api/buyer/offers",
            "/api/buyer/accepted-offers"
        ])

    if dealer_token:
        test_endpoints("dealer", dealer_token, [
            "/api/dealer/products",
            "/api/dealer/bids"
        ])

    if admin_token:
        test_endpoints("admin", admin_token, [
            "/api/admin/users",
            "/api/admin/pools",
            "/api/admin/bids"
        ])

    print("\n========== TESTING FINISHED ==========")


if __name__ == "__main__":
    main()
