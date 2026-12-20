Quorum

About

Quorum is an innovative group-buying service that helps people purchase costly items more easily and at favourable prices.

For example, buying cars, bicycles, furnishings and major appliances can prove costly – particularly where individuals make purchases. Quorum groups together a number of people and enables them to collectively negotiate with suitable dealers to obtain favourable prices.

People can set up (or join) a group buy for specific items. When a sufficient number of people have joined, the group is secured and suitable dealers are asked to place bids. Bids are not revealed until after the bid period has closed. Following this, the lowest acceptable bid is identified and people can then accept or reject this offer.

Our aim is to provide a transparent and reliable service which benefits both consumers and dealers.

What We Are Doing

Using Quorum we will:

Facilitate people to obtain favourable prices by grouping together to make purchases.

Link people with appropriately authorised and recognised dealers.

Provide a fair method of bidding using a sealed-bid process.

Provide a secure way for people to make refundable deposits (via a payment sandbox) to secure their place in a group buy.

Help people assess whether a dealer is providing a fair price for items.

Detect any unusual or potentially fraudulent bid behaviour.

Provide access to people who speak English, Telugu and/or Hindi.

How It Works

People:

Register and log in.

Browse for items and group buys.

Set up or join group buys.

When sufficient people have joined a group buy, it is secured.

People then make and confirm their refundable deposit (using a payment sandbox).

Approved dealers place their bids prior to a specified cut-off date.

Bids are not revealed until after the cut-off date.

The lowest acceptable bid is then identified and made available to people who can then accept or reject it.

Following acceptance, a redemption code is produced for people to present to dealers at their showrooms.

Modules

There are four modules within this project which can be developed and administered independently.

1. Buyer

This module is for people wishing to take part in group buys.

People can:

Register and log in.

Browse items and group buys.

Search for group buys by item, brand and location.

Set up and join group buys.

See how many people have joined a group buy.

Monitor group buy information.

Check their deposit and payments.

View dealer bids and successful offers.

Accept or reject offers.

View the redemption code.

Use multiple languages.

2. Dealer

Dealers can also take part in group buys using this module.

Key functions include:

Register and log in.

Confirm GSTIN.

Upload information for verification.

Await administrator approval.

Browse group buys.

Place sealed bids.

Monitor their bids and any awards.

Receive key information.

Only pre-approved and verified dealers will be permitted to place bids.

3. Admin

This module is used to oversee and control Quorum.

Administrators can:

Log in securely.

Manage both consumer and dealer information.

Review dealer information to approve or reject.

Monitor group buys.

Monitor bid and award information (without seeing bids prior to the cut-off date).

Review key information.

Access audit information.

4. Backend

This module links the three previously mentioned modules and manages key functionality.

It:

Authenticates and authorises users.

Manages items and group buys.

Sets up and joins group buys.

Secures group buys.

Handles dealer bids.

Manages offers and identifies successful bids.

Monitors deposits and payments.

Generates and checks redemption codes.

Maintains data.

Ensures security and controls access.

Technologies

Different technologies are used for various aspects of Quorum as summarised below.

Component

Technology

Buyer Front-end

Streamlit, HTML, CSS and JavaScript

Dealer Front-end

React and TypeScript

Backend

Python and FastAPI

Database

SQLite and/or PostgreSQL

Authentication

JWT

Password

bcrypt

API

RESTful API

Data

pandas

Machine Learning

scikit-learn

Payments

Razorpay and Cashfree sandbox

Version Control

Git and GitHub

Editor

Visual Studio Code

Phase 2 Enhancements

As mentioned earlier, we are enhancing Quorum in a number of ways.

1. Group Buy and Bidding

We are further developing Quorum to automatically secure group buys and handle refundable deposits. Approved dealers will then be able to securely place bids.

After the bid period has ended, the system will automatically recognise the lowest acceptable bid and people will then have 24 hours to confirm (or reject) this offer.

2. Fair Pricing and Detecting Fraud

While obtaining the lowest bid does not necessarily guarantee that a good price will be obtained, we are developing a mechanism to assist people to recognise whether a dealer’s offer is lower, equal to or higher than expected market prices.

We also intend to implement basic rules to recognise any potentially fraudulent activity such as very similar bids and repeated instances of the same dealers winning bids.

Furthermore, we are exploring the use of machine learning to predict how long it may take for a group buy to achieve its desired level of participation.

3. Dealer Checks and Information

To enhance trust in Quorum, dealers must first be verified (both via GSTIN and by an administrator) before being permitted to place bids.

We are also developing mechanisms to notify both people and dealers regarding key information relating to group buys (when they are secured), bids and successful offers as well as refund details.

4. Security

As mentioned, Quorum manages important information such as consumer details, deposits and bids – thus security is key.

We are:

Defining distinct roles for consumers, dealers and administrators.

Implementing secure authentication using JWT.

Hashing passwords.

Validating information.

Controlling API usage.

Securing bid information.

Securely storing sensitive information relating to Quorum.

Keeping records of key actions.

5. Support for Multiple Languages

To facilitate people from less urban areas to use Quorum, we are:

Providing support for English, Telugu and Hindi.

Adding a facility to change between languages.

Providing text-to-speech facilities for key information.

Producing mobile-compatible web pages.

Supporting phones with smaller screens.

Developing a simple guide to assist new users.

Project Organisation

The project is organised into four folders – one for each module.

Quorum/
│
├── admin-module/
│
├── backend-api/
│   ├── backend/
│   │   └── app/
│   │       ├── main.py
│   │       ├── models/
│   │       ├── routes/
│   │       └── services/
│   ├── database/
│   └── requirements.txt
│
├── buyer-module/
│   ├── app.py
│   ├── buyer/
│   ├── css/
│   ├── js/
│   ├── login.html
│   ├── dashboard.html
│   └── requirements.txt
│
├── dealer-module/
│
├── .venv/
├── .gitignore
└── README.md

Note: The contents of each folder may change as work progresses.

Running the Project

Prerequisites

Ensure that you have:

Python

Node.js and npm (for React modules)

Git

Visual Studio Code

1. Cloning

Clone the project using:

git clone https://github.com/JessicaBhupathi/Quorum.git

cd Quorum

2. Creating and Activating a Virtual Environment

Create and activate a virtual environment using:

python -m venv .venv

.\.venv\Scripts\Activate.ps1

3. Installing Backend Dependencies

Install the necessary components for the backend using:

pip install -r .\backend-api\requirements.txt

4. Starting the Backend

Within the top-level Quorum folder, start the backend using:

$env:SECRET_KEY="your-local-development-secret"

$env:PYTHONPATH="$PWD\backend-api"

python -m uvicorn backend.app.main:app --reload --host 127.0.0.1 --port 8000

The backend can then be accessed at:

http://127.0.0.1:8000

To explore and test the APIs, go to:

http://127.0.0.1:8000/docs

5. Starting the Buyer Module

For the Streamlit version:

cd buyer-module

streamlit run app.py

For the HTML version (where the HTML, CSS and JavaScript front-end is used):

cd buyer-module

python -m http.server 5500

Open:

http://127.0.0.1:5500/login.html

Both the dealer and admin modules can also be started using relevant instructions.

Testing

We are working to test key functionality including:

Consumer and dealer/admin access.

Setting up and joining group buys.

Securing group buys.

Verifying dealers.

Placing and revealing bids.

Identifying successful offers.

Confirming offers.

Generating and using redemption codes.

Analysing fair pricing and recognising potential fraudulent activity.

Backend tests can be executed using:

python -m pytest backend-api/tests -v

If the pytest-cov package is also installed, test coverage can be obtained by:

python -m pytest backend-api/tests --cov=backend --cov-report=term-missing

Team

Quorum is being developed by a team – each person working on a specific aspect of the service.

Member 1 – Buyer

Member 2 – Backend

Member 3 – Dealer

Member 4 – Admin

All modules connect to a shared backend API.

Future Developments

Further enhancements can be made to Quorum such as:

Developing dedicated mobile apps for Android and iPhone.

Enhancing the ability to analyse popular items for which people wish to make group buys.

Better recognition of potentially fraudulent and collusive activity.

Expanding the range of both dealers and items.

Introducing further information notification facilities.

Integrating payment services (following appropriate security and regulatory checks) for live use.

Deploying Quorum using a PostgreSQL database to support scalable operation.

Repository

https://github.com/JessicaBhupathi/Quorum

Conclusion

Rather than individuals negotiating with dealers to make purchases, Quorum groups people together and allows recognised dealers to bid for their business.

By incorporating group buying, sealed bids, dealer checks, price analysis and secure payments, we aim to provide an effective service which assists people to make well-informed purchase decisions and provides dealers with a means to engage with a number of customers via a single group buy.
