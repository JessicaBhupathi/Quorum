
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { DealerRoutes } from '../DealerRoutes';

const BLR_AC = 'Split AC, 1.5 ton';
const ROUTER_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true } as const;

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]} future={ROUTER_FLAGS}>
      <Routes>
        <Route path="/dealer/*" element={<DealerRoutes />} />
      </Routes>
    </MemoryRouter>,
  );
}

function signedInAs(id: string) {
  localStorage.setItem('bulkbuy.dealer.session', JSON.stringify(id));
}

const heading = (name: string | RegExp, level = 1) =>
  screen.findByRole('heading', { name, level });

describe('login', () => {
  it('shows the sign-in form and sends signed-out visitors there', async () => {
    renderAt('/dealer/pools');
    expect(await heading('Sign in to your dealer account')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
  });

  it('rejects empty and wrong credentials with a clear message', async () => {
    const user = userEvent.setup();
    renderAt('/dealer/login');
    await user.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter your email and password.');
    await user.type(screen.getByLabelText('Email'), 'dealer-b@demo.in');
    await user.type(screen.getByLabelText('Password'), 'WrongPass123!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
  });

  it('signs in with entered credentials and does not show demo account shortcuts', async () => {
    const user = userEvent.setup();
    renderAt('/dealer/login');
    expect(screen.queryByRole('region', { name: 'Demo accounts' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Fill in Dealer/ })).not.toBeInTheDocument();
    await user.type(await screen.findByLabelText('Email'), 'dealer-b@demo.in');
    await user.type(screen.getByLabelText('Password'), 'DemoPass123!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await heading('Welcome back, Anitha Rao')).toBeInTheDocument();
  });

  it('signs out and returns to the login page', async () => {
    const user = userEvent.setup();
    signedInAs('dealer-b');
    renderAt('/dealer/dashboard');

    const profileButton = await screen.findByRole('button', {
      name: /Bengaluru Cool Home Appliances/,
    });

    await user.click(profileButton);

    expect(profileButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu')).toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));

    expect(await heading('Sign in to your dealer account')).toBeInTheDocument();
    expect(localStorage.getItem('bulkbuy.dealer.session')).toBeNull();
  });
});

describe('registration', () => {
  it('shows an error for every invalid field on submit', async () => {
    const user = userEvent.setup();
    renderAt('/dealer/register');
    await user.click(await screen.findByRole('button', { name: 'Create dealer account' }));
    expect(screen.getByText('Enter your showroom or business name.')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid 10-digit Indian mobile number.')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Choose the city you sell in.')).toBeInTheDocument();
    expect(screen.getByText(/valid 15-character GSTIN/)).toBeInTheDocument();
    expect(screen.getByLabelText('Business or showroom name')).toHaveAttribute('aria-invalid', 'true');
  });

  it('creates an account, signs in and explains the pending verification', async () => {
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
    await user.click(screen.getByRole('button', { name: 'Create dealer account' }));
    expect(await heading('Welcome back, Neha Rao')).toBeInTheDocument();
    expect(screen.getByText(/waiting for admin verification/)).toBeInTheDocument();
  });

  it('tells the user when the email is already registered', async () => {
    const user = userEvent.setup();
    renderAt('/dealer/register');
    await user.type(await screen.findByLabelText('Business or showroom name'), 'Copy Motors');
    await user.type(screen.getByLabelText('Owner or manager name'), 'Copy Cat');
    await user.type(screen.getByLabelText('Mobile number'), '9845011111');
    await user.type(screen.getByLabelText('Email'), 'dealer-a@demo.in');
    await user.selectOptions(screen.getByLabelText('City you sell in'), 'Pune');
    await user.type(screen.getByLabelText('GSTIN'), '27AAAAA0000A1Z5');
    await user.type(screen.getByLabelText('Password'), 'Strong123');
    await user.type(screen.getByLabelText('Confirm password'), 'Strong123');
    await user.click(screen.getByRole('button', { name: 'Create dealer account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/already exists/);
  });
});

describe('dashboard', () => {
  it('shows the dealer\'s numbers, closing-soon pools and latest bids', async () => {
    signedInAs('dealer-b');
    renderAt('/dealer/dashboard');
    expect(await heading('Welcome back, Anitha Rao')).toBeInTheDocument();
    const stat = (label: string) => screen.getByText(label).parentElement!;
    expect(stat('Open pools to bid on')).toHaveTextContent('6');
    expect(stat('Closing within 48 hours')).toHaveTextContent('1');
    expect(stat('Pending bids')).toHaveTextContent('1');
    expect(stat('Approved bids')).toHaveTextContent('1');
    expect(screen.getByRole('heading', { name: 'Pools closing soonest' })).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.getByRole('heading', { name: 'Your latest bids' })).toBeInTheDocument();
    expect(screen.queryByText(/waiting for admin verification/)).not.toBeInTheDocument();
  });
});

describe('available pools', () => {
  it('lists open pools with category, city, buyer count and a bid action', async () => {
    signedInAs('dealer-b');
    renderAt('/dealer/pools');
    expect(await heading('Available buyer pools')).toBeInTheDocument();
    expect(await screen.findAllByRole('article')).toHaveLength(6);
    const ac = screen.getByRole('article', { name: BLR_AC });
    expect(within(ac).getByText('Appliance')).toBeInTheDocument();
    expect(within(ac).getByText('Bengaluru, any brand')).toBeInTheDocument();
    expect(within(ac).getByText(/of 20 buyers joined/)).toHaveTextContent('14 of 20 buyers joined');
    expect(within(ac).getByRole('progressbar', { name: /Buyers joined/ })).toHaveAttribute('aria-valuenow', '14');
    expect(within(ac).getByText('\u20B960,000')).toBeInTheDocument();
    expect(within(ac).getByRole('link', { name: /Place a bid/ })).toHaveAttribute('href', '/dealer/pools/p-ac-blr');
    const scooter = screen.getByRole('article', { name: 'Electric scooters' });
    expect(within(scooter).getByText('Pending')).toBeInTheDocument();
    expect(within(scooter).getByRole('link', { name: /View your bid/ })).toBeInTheDocument();
  });

  it('filters by city and category and explains an empty result', async () => {
    const user = userEvent.setup();
    signedInAs('dealer-b');
    renderAt('/dealer/pools');
    await screen.findAllByRole('article');
    await user.selectOptions(screen.getByLabelText('City'), 'Hyderabad');
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));
    await user.selectOptions(screen.getByLabelText('Product category'), 'Car');
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));
    expect(screen.getByRole('article', { name: /Hyundai/ })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Product category'), 'Furniture');
    expect(await screen.findByText(/No pools match these filters/)).toBeInTheDocument();
  });

  it('sorts by most buyers', async () => {
    const user = userEvent.setup();
    signedInAs('dealer-b');
    renderAt('/dealer/pools');
    await screen.findAllByRole('article');
    await user.selectOptions(screen.getByLabelText('Sort by'), 'buyers');
    const first = screen.getAllByRole('article')[0];
    expect(within(first).getByText(/19/)).toBeInTheDocument();
  });
});

describe('submit bid', () => {
  it('shows pool details and the four price fields', async () => {
    signedInAs('dealer-b');
    renderAt('/dealer/pools/p-ac-blr');
    expect(await heading(BLR_AC)).toBeInTheDocument();
    const summary = screen.getByRole('region', { name: 'Pool details' });
    expect(within(summary).getByText('Bengaluru')).toBeInTheDocument();
    expect(within(summary).getByText('\u20B960,000')).toBeInTheDocument();
    expect(summary).toHaveTextContent('14 of 20 buyers joined');
    for (const n of [5, 10, 15, 20]) {
      expect(screen.getByLabelText(new RegExp(`Price for ${n} buyers`))).toBeInTheDocument();
    }
    expect(screen.getByText(/never buyer|names and phone numbers are shared only after/i)).toBeInTheDocument();
  });

  it('blocks an empty submit and shows what to fix', async () => {
    const user = userEvent.setup();
    signedInAs('dealer-b');
    renderAt('/dealer/pools/p-ac-blr');
    await user.click(await screen.findByRole('button', { name: 'Review bid' }));
    expect(screen.getByText('Enter the price for 5 buyers.')).toBeInTheDocument();
    expect(screen.getByText('Enter the price for 20 buyers.')).toBeInTheDocument();
    expect(screen.getByText('Confirm your stock to continue.')).toBeInTheDocument();
    expect(screen.getByText('Accept this to continue.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Fix the highlighted items');
    expect(screen.queryByRole('heading', { name: 'Review your sealed bid' })).not.toBeInTheDocument();
  });

  it('rejects a price that rises with more buyers and shows the discount for valid ones', async () => {
    const user = userEvent.setup();
    signedInAs('dealer-b');
    renderAt('/dealer/pools/p-ac-blr');
    await user.type(await screen.findByLabelText(/Price for 5 buyers/), '51000');
    await user.type(screen.getByLabelText(/Price for 10 buyers/), '55800');
    await user.tab();
    expect(screen.getByText(/Must be .*51,000 or lower/)).toBeInTheDocument();
    expect(screen.getByText('15% below standard')).toBeInTheDocument();
  });

  it('reviews, sends the sealed bid and shows it on My bids', async () => {
    const user = userEvent.setup();
    signedInAs('dealer-b');
    renderAt('/dealer/pools/p-ac-blr');
    await user.type(await screen.findByLabelText(/Price for 5 buyers/), '58000');
    await user.type(screen.getByLabelText(/Price for 10 buyers/), '55,800');
    await user.type(screen.getByLabelText(/Price for 15 buyers/), '53400');
    await user.type(screen.getByLabelText(/Price for 20 buyers/), '51000');
    await user.click(screen.getByLabelText(/I have stock for all 20 units/));
    await user.click(screen.getByLabelText(/final on-road prices/));
    await user.click(screen.getByRole('button', { name: 'Review bid' }));
    expect(await heading('Review your sealed bid', 2)).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '\u20B955,800' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit prices' }));
    expect(screen.getByLabelText(/Price for 10 buyers/)).toHaveValue('55,800');
    await user.click(screen.getByRole('button', { name: 'Review bid' }));
    await user.click(await screen.findByRole('button', { name: 'Send sealed bid' }));
    expect(await heading('My bids')).toBeInTheDocument();
    expect(screen.getByText(/Your sealed bid on Split AC, 1.5 ton was sent/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All (4)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pending (2)' })).toBeInTheDocument();
  });

  it('shows an existing bid read-only instead of the form', async () => {
    signedInAs('dealer-b');
    renderAt('/dealer/pools/p-scooter-pune');
    expect(await heading('Your sealed bid', 2)).toBeInTheDocument();
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '\u20B91,03,000' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Review bid' })).not.toBeInTheDocument();
  });

  it('says a closed pool is closed', async () => {
    signedInAs('dealer-c');
    renderAt('/dealer/pools/p-wm-chn');
    expect(await screen.findByText('This pool is closed for bids.')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Price for 5 buyers/)).not.toBeInTheDocument();
  });

  it('keeps unverified dealers from bidding', async () => {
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
    await user.click(screen.getByRole('button', { name: 'Create dealer account' }));
    await heading('Welcome back, Neha Rao');
    await user.click(screen.getByRole('link', { name: 'Available pools' }));
    await user.click(await screen.findByRole('link', { name: /Place a bid on Split AC/ }));
    expect(await screen.findByText(/bidding is switched off/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Price for 5 buyers/)).not.toBeInTheDocument();
  });

  it('handles an unknown pool', async () => {
    signedInAs('dealer-b');
    renderAt('/dealer/pools/nope');
    expect(await screen.findByRole('alert')).toHaveTextContent('This pool does not exist.');
  });
});

describe('my bids', () => {
  it('shows the sample bids with their statuses and tier prices', async () => {
    signedInAs('dealer-b');
    renderAt('/dealer/bids');
    expect(await heading('My bids')).toBeInTheDocument();
    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getByText('Approved')).toBeInTheDocument();
    expect(screen.getAllByText('Rejected').length).toBeGreaterThan(0);
    const won = within(screen.getByRole('heading', { name: 'Washing machines' }).closest('li')!);
    expect(won.getByText(/\u20B926,800/)).toBeInTheDocument();
    expect(won.getByText('(16% off)')).toBeInTheDocument();
  });

  it('filters by status with live counts', async () => {
    const user = userEvent.setup();
    signedInAs('dealer-b');
    renderAt('/dealer/bids');
    await screen.findAllByRole('listitem');
    expect(screen.getByRole('button', { name: 'All (3)' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Approved (1)' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Washing machines' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rejected (1)' }));
    expect(screen.getByRole('heading', { name: 'Smart TVs, 43 inch' })).toBeInTheDocument();
  });

  it('shows a helpful empty state for a dealer with no bids', async () => {
    signedInAs('dealer-c');
    renderAt('/dealer/bids');
    expect(await screen.findByText(/You have not placed any bids yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse available pools' })).toHaveAttribute('href', '/dealer/pools');
  });
});

describe('routing', () => {
  it('shows a not-found page for unknown dealer URLs', async () => {
    renderAt('/dealer/nope');
    expect(await heading('Page not found')).toBeInTheDocument();
  });

  it('redirects /dealer to the dashboard when signed in', async () => {
    signedInAs('dealer-a');
    renderAt('/dealer');
    expect(await heading('Welcome back, Ramesh Kumar')).toBeInTheDocument();
  });
});
