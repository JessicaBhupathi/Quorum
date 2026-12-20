
import streamlit as st

from buyer.services.api_client import (
    APIError,
    register_buyer,
    login_buyer,
    get_products,
    get_pools,
    join_pool,
)


# ---------------------------------
# CUSTOM STYLING
# ---------------------------------


def apply_custom_styles():
    st.markdown("""
    <style>
    /* Main background */
    .stApp {
        background:
            radial-gradient(
                ellipse at 55% 25%,
                rgba(255, 115, 140, 0.16),
                transparent 32%
            ),
            #f5f4f5;
        color: #171719;
    }

    .block-container {
        max-width: 1600px;
        padding: 1.5rem 2rem 3rem;
    }

    /* Typography */
    h1, h2, h3, p, label {
        color: #171719;
    }

    h1 {
        font-size: 2.7rem !important;
        font-weight: 450 !important;
        letter-spacing: -1.5px !important;
    }

    h2, h3 {
        font-weight: 600 !important;
        letter-spacing: -0.5px;
    }

    /* Sidebar */
    [data-testid="stSidebar"] {
        background: #1b1b1e;
    }

    [data-testid="stSidebar"] * {
        color: #f8f8fa;
    }

    /* Buttons */
    .stButton > button,
    .stFormSubmitButton > button {
        background: #ff4d5e;
        color: white;
        border: none;
        border-radius: 24px;
        min-height: 43px;
        font-weight: 650;
        transition: 0.2s ease;
    }

    .stButton > button:hover,
    .stFormSubmitButton > button:hover {
        background: #e03048;
        color: white;
        border: none;
    }

    /* Dark dashboard cards */
    [data-testid="stVerticalBlockBorderWrapper"] {
        background: #222225;
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 24px;
        padding: 20px;
        box-shadow: 0 10px 30px rgba(20,20,30,0.08);
    }

    [data-testid="stVerticalBlockBorderWrapper"] * {
        color: #f8f8fa;
    }

    /* Inputs */
    .stTextInput input,
    .stNumberInput input {
        background: #ffffff;
        color: #171719;
        border-radius: 10px;
        border: 1px solid #dedee2;
    }

    /* Tabs */
    .stTabs [aria-selected="true"] {
        color: #e03048 !important;
        border-bottom-color: #ff4d5e !important;
    }

    /* Progress */
    .stProgress > div > div > div {
        background: #ff4d5e;
    }

    /* Metrics */
    [data-testid="stMetric"] {
        background: #6b6b70;
        border-radius: 20px;
        padding: 18px;
        border-bottom: 5px solid #ff4d5e;
    }

    [data-testid="stMetric"] * {
        color: #ffffff !important;
    }

    [data-testid="stMetricValue"] {
        font-size: 2rem;
    }

    /* Dividers */
    hr {
        border-color: rgba(20,20,25,0.12);
    }

    </style>
    """, unsafe_allow_html=True)



# ---------------------------------
# CONSTANTS
# ---------------------------------

CATEGORIES = [
    ("🚗", "Cars"),
    ("🏍️", "Bikes"),
    ("🛋️", "Furniture"),
    ("❄️", "Large Appliances"),
]


# ---------------------------------
# INITIALIZE SESSION DATA
# ---------------------------------

def initialize():

    defaults = {
        "access_token": None,
        "current_user": None,
        "logged_in_user": None,
        "joined_pools": [],
        "auth_notice": None,
        "selected_pool_id": None,
    }

    for key, value in defaults.items():
        if key not in st.session_state:
            st.session_state[key] = value


# ---------------------------------
# HELPER FUNCTIONS
# ---------------------------------

def extract_list(response):
    """Handle either a direct list or a list inside a response object."""

    if isinstance(response, list):
        return response

    if isinstance(response, dict):
        for key in ("products", "pools", "data", "items"):
            if isinstance(response.get(key), list):
                return response[key]

    return []


def format_price(value):
    """Format a price without inventing missing values."""

    if value is None:
        return "Not available"

    try:
        return f"₹{float(value):,.0f}"
    except (ValueError, TypeError):
        return str(value)


def fetch_products():
    try:
        response = get_products(st.session_state.access_token)
        return extract_list(response)
    except APIError as error:
        st.error(f"Could not load products: {error}")
        return []


def fetch_pools():
    try:
        response = get_pools(st.session_state.access_token)
        return extract_list(response)
    except APIError as error:
        st.error(f"Could not load pools: {error}")
        return []


def get_pool_price_details(pool):
    """Read price values only when the backend provides them."""

    details = pool.get("price_details")

    if not isinstance(details, dict):
        return {}

    return details


def get_price_value(details, possible_keys):
    for key in possible_keys:
        if details.get(key) is not None:
            return details[key]

    return None


# ---------------------------------
# LOGIN AND REGISTRATION
# ---------------------------------

def render_auth():

    st.markdown(
        "<h1 style='text-align:center;'>🛒 Quorum</h1>",
        unsafe_allow_html=True
    )

    st.markdown(
        "<p style='text-align:center;'>Buy together. Save together.</p>",
        unsafe_allow_html=True
    )

    left, center, right = st.columns([1, 2, 1])

    with center:

        login_tab, register_tab = st.tabs(
            ["Login", "Create Account"]
        )

        # LOGIN
        with login_tab:

            st.subheader("Welcome Back")

            if st.session_state.auth_notice:
                st.success(st.session_state.auth_notice)
                st.session_state.auth_notice = None

            with st.form("login_form"):

                email = st.text_input("Email Address")

                password = st.text_input(
                    "Password",
                    type="password"
                )

                submit = st.form_submit_button(
                    "Login",
                    use_container_width=True
                )

                if submit:

                    email = email.strip().lower()

                    if not email or not password:
                        st.error("Please enter your email and password.")

                    else:
                        try:
                            response = login_buyer(email, password)

                            token = response.get("access_token")
                            user = response.get("user")

                            if not token or not isinstance(user, dict):
                                st.error(
                                    "Login response did not contain "
                                    "the expected user and access token."
                                )

                            elif user.get("role") != "buyer":
                                st.error(
                                    "This portal is only for buyer accounts."
                                )

                            else:
                                st.session_state.access_token = token
                                st.session_state.current_user = user
                                st.session_state.logged_in_user = user.get(
                                    "email", email
                                )
                                st.session_state.joined_pools = []

                                st.success("Login successful!")
                                st.rerun()

                        except APIError as error:
                            st.error(f"Login failed: {error}")

        # REGISTRATION
        with register_tab:

            st.subheader("Create Your Account")

            with st.form("register_form"):

                name = st.text_input("Full Name")

                email = st.text_input("Email Address")

                password = st.text_input(
                    "Create Password",
                    type="password"
                )

                confirm = st.text_input(
                    "Confirm Password",
                    type="password"
                )

                submit = st.form_submit_button(
                    "Register",
                    use_container_width=True
                )

                if submit:

                    name = name.strip()
                    email = email.strip().lower()

                    if not name or not email or not password or not confirm:
                        st.error("Please fill all required fields.")

                    elif len(name) < 2:
                        st.error("Name must contain at least 2 characters.")

                    elif "@" not in email:
                        st.error("Enter a valid email address.")

                    elif len(password) < 8:
                        st.error(
                            "Password must have at least 8 characters."
                        )

                    elif password != confirm:
                        st.error("Passwords do not match.")

                    else:
                        try:
                            response = register_buyer(
                                name=name,
                                email=email,
                                password=password
                            )

                            st.session_state.auth_notice = (
                                response.get(
                                    "message",
                                    "Registration successful! Please log in."
                                )
                            )

                            st.success(
                                "Account created successfully! "
                                "Please use the Login tab."
                            )

                        except APIError as error:
                            st.error(f"Registration failed: {error}")


# ---------------------------------
# BUYER DASHBOARD
# ---------------------------------

def render_dashboard():

    user = st.session_state.current_user or {}

    st.title("Buyer Dashboard")

    st.write(f"Welcome, **{user.get('name', 'Buyer')}!**")

    st.caption(
        "Discover products. Join buying groups. Save more."
    )

    st.divider()

    products = fetch_products()
    pools = fetch_pools()

    categories = {
        product.get("category")
        for product in products
        if product.get("category")
    }

    col1, col2, col3 = st.columns(3)

    with col1:
        st.metric("Product Categories", len(categories))

    with col2:
        st.metric("Available Pools", len(pools))

    with col3:
        st.metric(
            "Pools Joined This Session",
            len(st.session_state.joined_pools)
        )

    st.subheader("Explore Product Categories")

    columns = st.columns(4)

    for column, category in zip(columns, CATEGORIES):

        emoji, name = category

        with column:

            with st.container(border=True):

                st.markdown(
                    f"<h2 style='text-align:center;'>{emoji}</h2>",
                    unsafe_allow_html=True
                )

                st.markdown(
                    f"<p style='text-align:center;'><b>{name}</b></p>",
                    unsafe_allow_html=True
                )

    st.divider()

    st.subheader("How BulkBuy Works")

    st.write("1. Choose a product.")
    st.write("2. Join an available group-buying pool.")
    st.write("3. Dealers compete to offer a better price.")
    st.write("4. Accept the winning offer and receive your deal code.")

    st.info(
        "Explore Available Pools from the navigation menu."
    )


# ---------------------------------
# AVAILABLE POOLS
# ---------------------------------

def render_pools():

    st.title("Available Group-Buying Pools")

    st.caption(
        "Find a group, track its progress and join other buyers."
    )

    st.divider()

    products = fetch_products()
    pools = fetch_pools()

    if not pools:
        st.info(
            "No pools are currently available, or the backend returned "
            "no pool records."
        )
        return

    # Create product lookup for category information.
    product_lookup = {}

    for product in products:
        product_id = product.get("product_id")

        if product_id is not None:
            product_lookup[str(product_id)] = product

    for pool in pools:

        pool_id = pool.get("pool_id")

        if pool_id is None:
            continue

        pool_id = str(pool_id)

        product_id = pool.get("product_id")
        product = product_lookup.get(str(product_id), {})

        pool_name = (
            pool.get("product_name")
            or product.get("product_name")
            or "Unnamed Product"
        )

        category = (
            pool.get("category")
            or product.get("category")
            or "Not specified"
        )

        participants = int(
            pool.get("current_buyers", 0) or 0
        )

        target = int(
            pool.get("target_buyers", 0) or 0
        )

        status = str(pool.get("status", "unknown")).lower()

        price_details = get_pool_price_details(pool)

        base_price = get_price_value(
            price_details,
            ("base_price", "original_price", "standard_price")
        )

        current_price = get_price_value(
            price_details,
            ("current_price", "group_price", "final_price")
        )

        target_price = get_price_value(
            price_details,
            ("target_price", "target_group_price", "discounted_price")
        )

        with st.container(border=True):

            col1, col2 = st.columns([3, 1])

            with col1:

                st.subheader(pool_name)

                st.write(f"**Category:** {category}")

                st.caption(f"Pool ID: {pool_id}")

                st.caption(f"Status: {status.title()}")

                if st.button(
                    "View Details",
                    key=f"details_{pool_id}",
                    use_container_width=True
                ):
                    st.session_state.selected_pool_id = pool_id
                    st.rerun()


            with col2:

                if target > 0:
                    st.metric(
                        "Participants",
                        f"{participants}/{target}"
                    )
                else:
                    st.metric("Participants", participants)

            if target > 0:
                progress = min(participants / target, 1.0)
                st.progress(progress)

            # Price information from backend.
            price1, price2, price3 = st.columns(3)

            with price1:
                st.write("Standard price")
                st.write(f"**{format_price(base_price)}**")

            with price2:
                st.write("Current group price")
                st.write(f"**{format_price(current_price)}**")

            with price3:
                st.write("Target group price")
                st.write(f"**{format_price(target_price)}**")

            already_joined = (
                pool_id in st.session_state.joined_pools
            )

            is_full = target > 0 and participants >= target

            can_join = status == "open" and not is_full

            if already_joined:

                st.button(
                    "Joined ✓",
                    key=f"joined_{pool_id}",
                    disabled=True
                )

            elif is_full:

                st.button(
                    "Pool Full",
                    key=f"full_{pool_id}",
                    disabled=True
                )

            elif not can_join:

                st.button(
                    f"Pool {status.title()}",
                    key=f"closed_{pool_id}",
                    disabled=True
                )

            else:

                if st.button(
                    "Join Pool",
                    key=f"join_{pool_id}",
                    use_container_width=True
                ):

                    try:
                        response = join_pool(
                            pool_id=pool_id,
                            token=st.session_state.access_token
                        )

                        st.session_state.joined_pools.append(pool_id)

                        st.success(
                            response.get(
                                "message",
                                "Successfully joined the pool!"
                            )
                        )

                        st.rerun()

                    except APIError as error:
                        st.error(f"Could not join pool: {error}")


# ---------------------------------
# MAIN BUYER APPLICATION
# ---------------------------------

def run_buyer_app():

    initialize()

    apply_custom_styles()

    # Show login if buyer is not logged in.
    if not st.session_state.access_token:

        render_auth()
        return

    # Buyer navigation.
    st.sidebar.title("🛒 BulkBuy")

    st.sidebar.caption("Buyer Portal")

    user = st.session_state.current_user or {}

    st.sidebar.write(
        f"Hello, {user.get('name', 'Buyer')}"
    )

    page = st.sidebar.radio(
        "Navigation",
        [
            "Dashboard",
            "Available Pools",
            "Joined Pools",
            "Pool Details"
        ]
    )

    st.sidebar.divider()


    # Logout.
    if st.sidebar.button(
        "Logout",
        use_container_width=True
    ):

        st.session_state.access_token = None
        st.session_state.current_user = None
        st.session_state.logged_in_user = None
        st.session_state.joined_pools = []

        st.rerun()
        
    if page == "Dashboard":
        render_dashboard()

    elif page == "Available Pools":
        render_pools()

    elif page == "Joined Pools":
        render_joined_pools()

    elif page == "Pool Details":
        render_pool_details()

# ---------------------------------
# POOL DETAILS
# ---------------------------------

def render_pool_details():

    st.title("Pool Details")
    st.caption("View complete information about a buying group.")

    selected_id = st.session_state.selected_pool_id

    if not selected_id:
        st.info("Select a pool from Available Pools to view its details.")
        return

    pools = fetch_pools()

    selected_pool = next(
        (
            pool for pool in pools
            if str(pool.get("pool_id")) == str(selected_id)
        ),
        None
    )

    if not selected_pool:
        st.warning("This pool could not be found.")
        return

    pool = selected_pool

    name = pool.get("product_name") or "Unnamed Product"
    category = pool.get("category") or "Not specified"
    status = str(pool.get("status", "unknown")).title()

    participants = int(pool.get("current_buyers", 0) or 0)
    target = int(pool.get("target_buyers", 0) or 0)

    details = get_pool_price_details(pool)

    base_price = get_price_value(
        details,
        ("base_price", "original_price", "standard_price")
    )

    current_price = get_price_value(
        details,
        ("current_price", "group_price", "final_price")
    )

    target_price = get_price_value(
        details,
        ("target_price", "target_group_price", "discounted_price")
    )

    st.divider()

    st.subheader(name)

    st.write(f"**Category:** {category}")
    st.write(f"**Pool ID:** {selected_id}")
    st.write(f"**Status:** {status}")

    st.divider()

    st.subheader("Participation Progress")

    col1, col2 = st.columns(2)

    with col1:
        st.metric("Current Participants", participants)

    with col2:
        st.metric(
            "Target Participants",
            target if target > 0 else "Not specified"
        )

    if target > 0:
        st.progress(min(participants / target, 1.0))

    st.divider()

    st.subheader("Pricing Information")

    col1, col2, col3 = st.columns(3)

    with col1:
        st.caption("Standard Price")
        st.subheader(format_price(base_price))

    with col2:
        st.caption("Current Group Price")
        st.subheader(format_price(current_price))

    with col3:
        st.caption("Target Group Price")
        st.subheader(format_price(target_price))

    st.divider()

    already_joined = (
        str(selected_id) in st.session_state.joined_pools
    )

    is_full = target > 0 and participants >= target

    if already_joined:
        st.success("You have already joined this pool.")

    elif is_full:
        st.warning("This pool has reached its participant limit.")

    elif str(pool.get("status", "")).lower() == "open":

        if st.button("Join This Pool", use_container_width=True):

            try:
                response = join_pool(
                    pool_id=selected_id,
                    token=st.session_state.access_token
                )

                st.session_state.joined_pools.append(str(selected_id))

                st.success(
                    response.get(
                        "message",
                        "Successfully joined the pool!"
                    )
                )

                st.rerun()

            except APIError as error:
                st.error(f"Could not join pool: {error}")

    else:
        st.info("This pool is currently not accepting participants.")

# ---------------------------------
# JOINED POOLS
# ---------------------------------

def render_joined_pools():

    st.title("My Joined Pools")

    st.caption(
        "Track the group-buying pools you have joined."
    )

    st.divider()

    pools = fetch_pools()

    if not pools:
        st.info("No pool records are currently available.")
        return

    joined_ids = {
        str(pool_id)
        for pool_id in st.session_state.joined_pools
    }

    joined_pools = [
        pool for pool in pools
        if str(pool.get("pool_id")) in joined_ids
    ]

    if not joined_pools:
        st.info(
            "You haven't joined any pools in this session yet."
        )
        st.write("Visit Available Pools to find a group and join.")
        return

    st.metric("Total Pools Joined", len(joined_pools))

    for pool in joined_pools:

        pool_id = str(pool.get("pool_id"))

        pool_name = (
            pool.get("product_name")
            or "Unnamed Product"
        )

        participants = int(
            pool.get("current_buyers", 0) or 0
        )

        target = int(
            pool.get("target_buyers", 0) or 0
        )

        status = str(
            pool.get("status", "unknown")
        ).title()

        with st.container(border=True):

            col1, col2 = st.columns([3, 1])

            with col1:
                st.subheader(pool_name)
                st.caption(f"Pool ID: {pool_id}")
                st.write(f"**Status:** {status}")

            with col2:
                if target > 0:
                    st.metric(
                        "Participants",
                        f"{participants}/{target}"
                    )
                else:
                    st.metric(
                        "Participants",
                        participants
                    )

            if target > 0:
                st.progress(
                    min(participants / target, 1.0)
                )

