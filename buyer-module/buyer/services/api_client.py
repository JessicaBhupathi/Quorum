
import os
import requests

API_BASE_URL = os.getenv(
    "QUORUM_API_URL",
    "http://127.0.0.1:8000"
)


class APIError(Exception):
    """Raised when the Quorum backend returns an error."""
    pass


def _request(method, endpoint, token=None, data=None):

    url = f"{API_BASE_URL}{endpoint}"

    headers = {}

    if token:
        headers["Authorization"] = f"Bearer {token}"

    try:
        response = requests.request(
            method=method,
            url=url,
            json=data,
            headers=headers,
            timeout=10
        )

        try:
            result = response.json()
        except ValueError:
            result = {}

        if not response.ok:
            detail = result.get(
                "detail",
                result.get("message", "Request failed")
            )
            raise APIError(
                f"{detail} (HTTP {response.status_code})"
            )

        return result

    except requests.exceptions.ConnectionError:
        raise APIError(
            "Cannot connect to Quorum backend. "
            "Make sure the FastAPI server is running."
        )

    except requests.exceptions.Timeout:
        raise APIError("The backend request timed out.")

    except requests.exceptions.RequestException as error:
        raise APIError(f"Network error: {error}")


def register_buyer(name, email, password):

    data = {
        "name": name,
        "email": email,
        "password": password,
        "role": "buyer"
    }

    return _request(
        "POST",
        "/api/auth/register",
        data=data
    )


def login_buyer(email, password):

    data = {
        "email": email,
        "password": password
    }

    return _request(
        "POST",
        "/api/auth/login",
        data=data
    )


def get_products(token):

    return _request(
        "GET",
        "/api/buyer/products",
        token=token
    )


def get_pools(token):

    return _request(
        "GET",
        "/api/buyer/pools",
        token=token
    )


def join_pool(pool_id, token):

    return _request(
        "POST",
        f"/api/buyer/pools/{pool_id}/join",
        token=token
    )

def get_joined_pools(token):

    return _request(
        "GET",
        "/api/buyer/joined-pools",
        token=token
    )