
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockAdmin, mockApi, mockConfig } from '../api/mockApi';
import { ApiError } from '../types';
import { heading, renderAt, signedInAs } from './utils';

beforeEach(() => {
  mockConfig.requireSession = true;
  vi.restoreAllMocks();
});

async function enterCode(user: ReturnType<typeof userEvent.setup>, code: string) {
  await user.click(await screen.findByRole('button', { name: 'Enter code' }));
  await user.type(screen.getByLabelText('Deal code'), code);
  await user.click(screen.getByRole('button', { name: 'Check code' }));
}

async function fillPurchase(
  user: ReturnType<typeof userEvent.setup>,
  over: Partial<Record<string, string>> = {},
) {
  const v = {
    txn: 'TXN-2026-0001',
    invoice: 'INV-7788',
    amount: '26800',
    product: 'Front-load washing machine 7 kg',
    ...over,
  };

  await user.type(await screen.findByLabelText('Transaction reference'), v.txn);
  await user.type(screen.getByLabelText('Invoice number'), v.invoice);
  await user.type(screen.getByLabelText(/Sale amount/), v.amount);
  await user.type(screen.getByLabelText('Product sold'), v.product);
}

async function signOut(user: ReturnType<typeof userEvent.setup>) {
  const profileButton = await screen.findByRole('button', {
    name: /Bengaluru Cool Home Appliances/,
  });

  await user.click(profileButton);
  await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));
}

describe('dealer registration switch', () => {
  it('hides the form and explains when the admin has closed registration', async () => {
    await mockAdmin.setRegistrationEnabled(false);
    renderAt('/dealer/register');

    expect(await screen.findByText(/Dealer registration is closed/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Business or showroom name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create dealer account' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Sign in' }).length).toBeGreaterThan(0);
  });

  it('shows the form when registration is open', async () => {
    renderAt('/dealer/register');

    expect(await screen.findByRole('button', { name: 'Create dealer account' })).toBeInTheDocument();
  });

  it('fails safe and offers a retry if the setting cannot be loaded', async () => {
    const user = userEvent.setup();

    vi.spyOn(mockApi, 'getRegistrationSettings').mockRejectedValueOnce(
      new Error('Could not reach the server.'),
    );

    renderAt('/dealer/register');

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server.');

    expect(screen.queryByLabelText('Business or showroom name')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByLabelText('Business or showroom name')).toBeInTheDocument();
  });

  it('shows a server-side registration refusal if the switch flips mid-form', async () => {
    const user = userEvent.setup();

    renderAt('/dealer/register');

    await user.type(await screen.findByLabelText('Business or showroom name'), 'Fresh Motors');
    await user.type(screen.getByLabelText('Owner or manager name'), 'Neha Rao');
    await user.type(screen.getByLabelText('Mobile number'), '9845099999');
    await user.type(screen.getByLabelText('Email'), 'neha@fresh.in');
    await user.selectOptions(screen.getByLabelText('City you sell in'), 'Pune');
    await user.type(screen.getByLabelText('GSTIN'), '27AAAAA0000A1Z5');
    await user.type(screen.getByLabelText('Password'), 'Strong123');
    await user.type(screen.getByLabelText('Confirm password'), 'Strong123');

    await mockAdmin.setRegistrationEnabled(false);

    await user.click(screen.getByRole('button', { name: 'Create dealer account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/registration is closed/i);
  });
});

describe('unauthorized access', () => {
  it.each([
    '/dealer/verify',
    '/dealer/offers/o-act-1',
    '/dealer/offers/o-act-1/purchase',
    '/dealer/offers/o-used/confirmed',
    '/dealer/bids',
    '/dealer/pools/p-ac-blr',
  ])('sends a signed-out visitor from %s to the login page', async (path) => {
    renderAt(path);

    expect(await heading('Sign in to your dealer account')).toBeInTheDocument();
  });
});

describe('verify buyer page', () => {
  it('is reachable from the navigation and the dashboard', async () => {
    signedInAs('dealer-b');
    renderAt('/dealer/dashboard');

    expect(await screen.findByRole('link', { name: 'Verify buyer' })).toHaveAttribute(
      'href',
      '/dealer/verify',
    );

    expect(screen.getByRole('link', { name: "Verify a buyer's code" })).toHaveAttribute(
      'href',
      '/dealer/verify',
    );
  });

  it('checks a valid code and shows the approved offer without private buyer data', async () => {
    const user = userEvent.setup();

    signedInAs('dealer-b');
    renderAt('/dealer/verify');

    await enterCode(user, 'bb-7k2q-41');

    expect(await heading('Approved offer')).toBeInTheDocument();

    const details = screen.getByRole('region', { name: 'Offer details' });

    expect(within(details).getByText('\u20B926,800')).toBeInTheDocument();
    expect(within(details).getByText('Washing machines')).toBeInTheDocument();
    expect(within(details).getByText('P-WM-CHN')).toBeInTheDocument();
    expect(within(details).getByText('\u20B926,300')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByText(/Valid until/)).toBeInTheDocument();
    expect(screen.getByText(/Offer OF-1001 for Priya S\./)).toBeInTheDocument();

    expect(document.body.textContent).not.toMatch(/Priya Sharma|98765|password/i);

    expect(
      screen.getByRole('link', { name: 'Continue to purchase confirmation' }),
    ).toHaveAttribute('href', '/dealer/offers/o-act-1/purchase');
  });

  it('rejects a malformed code before calling the server', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(mockApi, 'verifyCode');

    signedInAs('dealer-b');
    renderAt('/dealer/verify');

    await enterCode(user, 'hello');

    expect(await screen.findByRole('alert')).toHaveTextContent(/exactly as shown/);
    expect(spy).not.toHaveBeenCalled();
  });

  it('shows one identical message for unknown codes and other dealers\' codes', async () => {
    const user = userEvent.setup();

    signedInAs('dealer-b');
    renderAt('/dealer/verify');

    await enterCode(user, 'BB-NONE-00');

    const unknown = (await screen.findByRole('alert')).textContent;

    await user.clear(screen.getByLabelText('Deal code'));
    await user.type(screen.getByLabelText('Deal code'), 'BB-OTHR-31');
    await user.click(screen.getByRole('button', { name: 'Check code' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/not valid/),
    );

    expect(screen.getByRole('alert').textContent).toBe(unknown);
  });

  it('opens an expired offer but blocks processing it', async () => {
    const user = userEvent.setup();

    signedInAs('dealer-b');
    renderAt('/dealer/verify');

    await enterCode(user, 'BB-EXPD-10');

    expect(await heading('Approved offer')).toBeInTheDocument();
    expect(screen.getByText('Expired')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      /expired .* can no longer be processed/,
    );

    expect(
      screen.queryByRole('link', { name: /Continue to purchase/ }),
    ).not.toBeInTheDocument();
  });

  it('identifies an already-used offer and links to its confirmation', async () => {
    const user = userEvent.setup();

    signedInAs('dealer-b');
    renderAt('/dealer/verify');

    await enterCode(user, 'BB-USED-77');

    expect(await screen.findByText('Already used')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/PC-SEED-0001/);

    expect(
      screen.queryByRole('link', { name: /Continue to purchase/ }),
    ).not.toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'View the confirmation' })).toBeInTheDocument();
  });

  it('stops repeated wrong guesses', async () => {
    const user = userEvent.setup();

    signedInAs('dealer-b');

    for (let i = 0; i < 10; i++) {
      await mockApi.verifyCode(`BB-WRN${i}-00`).catch(() => undefined);
    }

    renderAt('/dealer/verify');

    await enterCode(user, 'BB-7K2Q-41');

    expect(await screen.findByRole('alert')).toHaveTextContent(/Too many wrong codes/);
  });

  it('tells unverified dealers why they cannot check codes yet', async () => {
    const user = userEvent.setup();

    await mockApi.register({
      businessName: 'Fresh Motors',
      ownerName: 'Neha Rao',
      phone: '9845099999',
      email: 'neha@fresh.in',
      city: 'Pune',
      gstin: '27AAAAA0000A1Z5',
      password: 'Strong123',
    });

    renderAt('/dealer/verify');

    expect(await screen.findByText(/waiting for admin verification/)).toBeInTheDocument();

    await enterCode(user, 'BB-7K2Q-41');

    expect(await screen.findByRole('alert')).toHaveTextContent(/still being verified/);
  });

  it('keeps manual entry available when the camera is unavailable', async () => {
    signedInAs('dealer-b');
    renderAt('/dealer/verify');

    expect(await screen.findByText(/Camera scanning is not available/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enter code' })).toBeInTheDocument();
  });
});

describe('offer page', () => {
  it('shows one dealer\'s offer only to that dealer', async () => {
    signedInAs('dealer-a');
    renderAt('/dealer/offers/o-act-1');

    expect(await screen.findByRole('alert')).toHaveTextContent('Offer not found.');
    expect(document.body.textContent).not.toMatch(/Washing machines/);
  });

  it('shows a not-found message for an unknown offer id', async () => {
    signedInAs('dealer-b');
    renderAt('/dealer/offers/nope');

    expect(await screen.findByRole('alert')).toHaveTextContent('Offer not found.');
    expect(screen.getByRole('link', { name: 'Verify another code' })).toBeInTheDocument();
  });
});

describe('purchase confirmation', () => {
  it('validates the transaction details', async () => {
    const user = userEvent.setup();

    signedInAs('dealer-b');
    renderAt('/dealer/offers/o-act-1/purchase');

    await user.click(await screen.findByRole('button', { name: 'Review purchase' }));

    expect(screen.getByText(/6 to 40 letters, numbers/)).toBeInTheDocument();
    expect(screen.getByText(/Enter the invoice number/)).toBeInTheDocument();
    expect(screen.getByText('Enter the sale amount in whole rupees.')).toBeInTheDocument();
    expect(screen.getByText(/Describe the product sold/)).toBeInTheDocument();

    expect(
      screen.queryByRole('heading', { name: 'Review and confirm' }),
    ).not.toBeInTheDocument();

    await fillPurchase(user, { amount: '25000' });

    await user.click(screen.getByRole('button', { name: 'Review purchase' }));

    expect(
      screen.getByText(/must equal the approved price of \u20B926,800/),
    ).toBeInTheDocument();
  });

  it('runs the whole flow: details, final review, confirmation, success page and no repeat', async () => {
    const user = userEvent.setup();

    signedInAs('dealer-b');
    renderAt('/dealer/offers/o-act-1');

    await user.click(
      await screen.findByRole('link', { name: 'Continue to purchase confirmation' }),
    );

    await fillPurchase(user);

    await user.click(screen.getByRole('button', { name: 'Review purchase' }));

    expect(await heading('Review and confirm')).toBeInTheDocument();
    expect(screen.getByText('TXN-2026-0001')).toBeInTheDocument();
    expect(screen.getByText('INV-7788')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit details' }));

    expect(screen.getByLabelText('Transaction reference')).toHaveValue('TXN-2026-0001');

    await user.click(screen.getByRole('button', { name: 'Review purchase' }));

    await user.click(await screen.findByRole('button', { name: 'Confirm purchase' }));

    expect(await heading('Purchase confirmed')).toBeInTheDocument();

    const reference = screen.getByTestId('purchase-reference').textContent!;

    expect(reference).toMatch(/^PC-\d{8}-[A-Z0-9]{6}$/);
    expect(screen.getByText('INV-7788')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Verify another buyer' })).toHaveAttribute(
      'href',
      '/dealer/verify',
    );

    expect(screen.getByRole('link', { name: 'Back to dashboard' })).toBeInTheDocument();

    expect(sessionStorage.getItem('bulkbuy.dealer.purchase-draft.o-act-1')).toBeNull();

    expect((await mockApi.verifyCode('BB-7K2Q-41')).status).toBe('used');

    expect(
      await mockApi
        .confirmPurchase('o-act-1', {
          transactionRef: 'TXN-2026-0099',
          invoiceNumber: 'INV-1',
          amount: 26800,
          purchaseDate: new Date().toISOString().slice(0, 10),
          productDetail: 'abc',
        })
        .catch((e: ApiError) => e.code),
    ).toBe('already_confirmed');
  });

  it('sends a returning visitor away from the form once the offer is used', async () => {
    signedInAs('dealer-b');
    renderAt('/dealer/offers/o-used/purchase');

    expect(await heading('Purchase confirmed')).toBeInTheDocument();
    expect(screen.getByTestId('purchase-reference')).toHaveTextContent('PC-SEED-0001');
  });

  it('sends the dealer back to the offer when it has expired', async () => {
    signedInAs('dealer-b');
    renderAt('/dealer/offers/o-exp/purchase');

    expect(await heading('Approved offer')).toBeInTheDocument();
    expect(screen.getByText('Expired')).toBeInTheDocument();
    expect(screen.queryByLabelText('Transaction reference')).not.toBeInTheDocument();
  });

  it('does not show a success page for a purchase that was never made', async () => {
    signedInAs('dealer-b');
    renderAt('/dealer/offers/o-act-2/confirmed');

    expect(await heading('Approved offer')).toBeInTheDocument();
    expect(screen.queryByText('Purchase confirmed')).not.toBeInTheDocument();
  });

  it('restores the typed details and the review step after a page refresh', async () => {
    const user = userEvent.setup();

    signedInAs('dealer-b');

    const first = renderAt('/dealer/offers/o-act-2/purchase');

    await fillPurchase(user);

    first.unmount();

    const second = renderAt('/dealer/offers/o-act-2/purchase');

    expect(await screen.findByLabelText('Transaction reference')).toHaveValue(
      'TXN-2026-0001',
    );

    expect(screen.getByLabelText('Product sold')).toHaveValue(
      'Front-load washing machine 7 kg',
    );

    await user.click(screen.getByRole('button', { name: 'Review purchase' }));

    await heading('Review and confirm');

    second.unmount();

    renderAt('/dealer/offers/o-act-2/purchase');

    expect(await heading('Review and confirm')).toBeInTheDocument();
  });

  it('keeps drafts separate for different offers', async () => {
    const user = userEvent.setup();

    signedInAs('dealer-b');

    const first = renderAt('/dealer/offers/o-act-2/purchase');

    await user.type(
      await screen.findByLabelText('Transaction reference'),
      'TXN-DRAFT-0002',
    );

    first.unmount();

    renderAt('/dealer/offers/o-act-3/purchase');

    expect(await screen.findByLabelText('Transaction reference')).toHaveValue('');
  });

  it('shows server field errors and returns to the form for correction', async () => {
    const user = userEvent.setup();

    vi.spyOn(mockApi, 'confirmPurchase').mockRejectedValueOnce(
      new ApiError('invalid_input', 'Check the transaction details.', {
        transactionRef: 'The bank rejected this reference.',
      }),
    );

    signedInAs('dealer-b');
    renderAt('/dealer/offers/o-act-3/purchase');

    await fillPurchase(user);

    await user.click(screen.getByRole('button', { name: 'Review purchase' }));

    await user.click(await screen.findByRole('button', { name: 'Confirm purchase' }));

    expect(
      await screen.findByText('The bank rejected this reference.'),
    ).toBeInTheDocument();

    expect(screen.getByRole('alert')).toHaveTextContent('Check the transaction details.');
    expect(screen.getByLabelText('Transaction reference')).toBeInTheDocument();
  }, 15000);

  it('shows a duplicate transaction reference problem and keeps the offer open', async () => {
    const user = userEvent.setup();

    signedInAs('dealer-b');

    await mockApi.confirmPurchase('o-act-1', {
      transactionRef: 'TXN-SAME-0001',
      invoiceNumber: 'INV-1',
      amount: 26800,
      purchaseDate: new Date().toISOString().slice(0, 10),
      productDetail: 'abc',
    });

    renderAt('/dealer/offers/o-act-2/purchase');

    await fillPurchase(user, { txn: 'TXN-SAME-0001' });

    await user.click(screen.getByRole('button', { name: 'Review purchase' }));

    await user.click(await screen.findByRole('button', { name: 'Confirm purchase' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /already used for another sale/,
    );

    expect((await mockApi.getOffer('o-act-2')).status).toBe('active');
  });

  it('cannot be submitted twice by a double click', async () => {
    const user = userEvent.setup();

    mockConfig.delayMs = 40;

    const spy = vi.spyOn(mockApi, 'confirmPurchase');

    signedInAs('dealer-b');
    renderAt('/dealer/offers/o-act-3/purchase');

    await fillPurchase(user);

    await user.click(screen.getByRole('button', { name: 'Review purchase' }));

    const confirm = await screen.findByRole('button', { name: 'Confirm purchase' });

    await user.dblClick(confirm);

    expect(await heading('Purchase confirmed')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('goes to the offer page if it expired while the form was open', async () => {
    const user = userEvent.setup();

    vi.spyOn(mockApi, 'confirmPurchase').mockRejectedValueOnce(
      new ApiError('offer_expired', 'This offer has expired and cannot be processed.'),
    );

    signedInAs('dealer-b');
    renderAt('/dealer/offers/o-act-3/purchase');

    await fillPurchase(user);

    await user.click(screen.getByRole('button', { name: 'Review purchase' }));

    await user.click(await screen.findByRole('button', { name: 'Confirm purchase' }));

    expect(await heading('Approved offer')).toBeInTheDocument();
  });

  it('clears the saved purchase draft when the dealer signs out', async () => {
    const user = userEvent.setup();

    signedInAs('dealer-b');
    renderAt('/dealer/offers/o-act-2/purchase');

    await user.type(
      await screen.findByLabelText('Transaction reference'),
      'TXN-DRAFT-0002',
    );

    await waitFor(() =>
      expect(
        sessionStorage.getItem('bulkbuy.dealer.purchase-draft.o-act-2'),
      ).not.toBeNull(),
    );

    await signOut(user);

    await heading('Sign in to your dealer account');

    expect(
      sessionStorage.getItem('bulkbuy.dealer.purchase-draft.o-act-2'),
    ).toBeNull();
  });

  it('cannot process another dealer\'s offer', async () => {
    signedInAs('dealer-a');
    renderAt('/dealer/offers/o-act-1/purchase');

    expect(await screen.findByRole('alert')).toHaveTextContent('Offer not found.');
    expect(screen.queryByLabelText('Transaction reference')).not.toBeInTheDocument();
  });
});

describe('login to confirmed purchase, start to finish', () => {
  it('signs in, bids, checks a buyer code and confirms the sale', async () => {
    const user = userEvent.setup();

    renderAt('/dealer/login');

    await user.type(screen.getByLabelText('Email'), 'dealer-b@demo.in');
    await user.type(screen.getByLabelText('Password'), 'DemoPass123!');

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await heading('Welcome back, Anitha Rao')).toBeInTheDocument();

    // Place a sealed bid.
    await user.click(screen.getByRole('link', { name: 'Available pools' }));

    await user.click(
      await screen.findByRole('link', { name: /Place a bid on Split AC/ }),
    );

    const ladder: Array<[number, string]> = [
      [5, '58000'],
      [10, '55800'],
      [15, '53400'],
      [20, '51000'],
    ];

    for (const [n, price] of ladder) {
      await user.type(
        await screen.findByLabelText(new RegExp(`Price for ${n} buyers`)),
        price,
      );
    }

    await user.click(screen.getByLabelText(/I have stock for all 20 units/));
    await user.click(screen.getByLabelText(/final on-road prices/));

    await user.click(screen.getByRole('button', { name: 'Review bid' }));

    await user.click(await screen.findByRole('button', { name: 'Send sealed bid' }));

    expect(await heading('My bids')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All (4)' })).toBeInTheDocument();

    // Sign out and back in: the bid is still there.
    await signOut(user);

    await user.type(screen.getByLabelText('Email'), 'dealer-b@demo.in');
    await user.type(screen.getByLabelText('Password'), 'DemoPass123!');

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await heading('Welcome back, Anitha Rao');

    await user.click(screen.getByRole('link', { name: 'My bids' }));

    expect(await screen.findByRole('button', { name: 'All (4)' })).toBeInTheDocument();

    // Verify a buyer and complete the sale.
    await user.click(screen.getByRole('link', { name: 'Verify buyer' }));

    await enterCode(user, 'BB-9M4R-52');

    await heading('Approved offer');

    await user.click(
      screen.getByRole('link', { name: 'Continue to purchase confirmation' }),
    );

    await fillPurchase(user, { txn: 'TXN-E2E-0001' });

    await user.click(screen.getByRole('button', { name: 'Review purchase' }));

    await user.click(await screen.findByRole('button', { name: 'Confirm purchase' }));

    expect(await heading('Purchase confirmed')).toBeInTheDocument();

    expect(screen.getByTestId('purchase-reference').textContent).toMatch(
      /^PC-\d{8}-[A-Z0-9]{6}$/,
    );
  }, 15000);
});
