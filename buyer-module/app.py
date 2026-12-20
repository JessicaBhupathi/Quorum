import streamlit as st

st.set_page_config(
    page_title="QUORUM | Buyer Portal",
    page_icon="🔺",
    layout="wide",
    initial_sidebar_state="collapsed"
)

from buyer.buyer_ui import run_buyer_app

run_buyer_app()
