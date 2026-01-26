import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ScheduleManagerPanel } from './ScheduleManagerPanel';
import { renderWithQueryClient } from '../../test/utils';
import { api } from '../../lib/api';
import { useOrganizationStore } from '../../store/organization';
import type { ScheduleManagerSnapshot, School } from '../../types/api';

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api')>('../../lib/api');
  return {
    ...actual,
    api: {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      put: vi.fn(),
      delete: vi.fn(),
      download: vi.fn(),
    },
  };
});

type ApiGetMock = ReturnType<typeof vi.fn>;

describe('ScheduleManagerPanel', () => {
  const apiGet = api.get as unknown as ApiGetMock;
  const schools: School[] = [
    { id: 'school-a', name: 'Sekolah Alpha', createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z' },
  ];

  const snapshot: ScheduleManagerSnapshot = {
    perspective: 'trainer',
    week: {
      start: '2025-04-07',
      end: '2025-04-13',
      days: [
        {
          date: '2025-04-07',
          slots: [],
        },
      ],
    },
    weeklyTrainerTotals: [],
    monthToDateTotals: [],
    midCycleTotals: [],
    monthOptions: ['2025-04'],
    selectedMonth: '2025-04',
    availableBranches: ['Downtown', 'Uptown'],
    activeBranch: null,
    generatedAt: '2025-04-07T00:00:00.000Z',
  staffSupportTotals: undefined,
  };

  let requests: Array<{ url: string; params: Record<string, unknown> }> = [];
  let activeUnmount: (() => void) | undefined;

  const expandScheduleSection = async (user: ReturnType<typeof userEvent.setup>) => {
    const toggleButton = await screen.findByRole('button', { name: /Schedule manager/i });
    await act(async () => {
      await user.click(toggleButton);
    });
  };

  beforeEach(() => {
    requests = [];
    apiGet.mockReset();
    apiGet.mockImplementation((url: string, config?: { params?: Record<string, unknown> }) => {
      requests.push({ url, params: config?.params ?? {} });
      return Promise.resolve(snapshot);
    });

    act(() => {
      useOrganizationStore.setState({ schools });
    });
    activeUnmount = undefined;
  });

  afterEach(() => {
    if (activeUnmount) {
      act(() => {
        activeUnmount?.();
      });
      activeUnmount = undefined;
    }
    act(() => {
      useOrganizationStore.setState({ schools: [] });
    });
    apiGet.mockReset();
    requests = [];
  });

  it('respects organization context and resets filters when state changes', async () => {
    const user = userEvent.setup();

    let renderResult: ReturnType<typeof renderWithQueryClient> | undefined;
    await act(async () => {
      renderResult = renderWithQueryClient(
        <ScheduleManagerPanel
          translationBase="test.scheduleManager"
          title="Schedule manager"
          description="Test snapshot"
        />,
      );
    });

    activeUnmount = renderResult?.unmount;

    await waitFor(() => expect(requests.length).toBeGreaterThan(0));
    expect(requests[0]).toMatchObject({
      url: '/scheduling/schedule-manager',
    });
  expect(requests[0].params).toEqual({ schoolId: 'school-a' });

    await expandScheduleSection(user);

    await screen.findByText('Branch filter');
    const [branchSelect] = (await screen.findAllByRole('combobox')) as HTMLSelectElement[];
    await act(async () => {
      await user.selectOptions(branchSelect, 'Downtown');
    });

    await waitFor(() => expect(requests.length).toBeGreaterThan(1));
    expect(requests[1].params).toMatchObject({ branch: 'Downtown', schoolId: 'school-a' });
    expect(branchSelect.value).toBe('Downtown');

    const updatedSchools: School[] = [
      { id: 'school-b', name: 'Sekolah Beta', createdAt: '2024-02-01T00:00:00.000Z', updatedAt: '2024-02-01T00:00:00.000Z' },
    ];
    await act(async () => {
      useOrganizationStore.setState({ schools: updatedSchools });
    });

    await waitFor(() => {
      expect(requests.length).toBeGreaterThan(2);
      const [updatedBranchSelect] = screen.getAllByRole('combobox') as HTMLSelectElement[];
      expect(updatedBranchSelect).toHaveValue('all');
    });

  const latestRequest = requests.at(-1);
  expect(latestRequest?.params).toMatchObject({ schoolId: 'school-b' });
  expect(latestRequest?.params).not.toHaveProperty('branch');
  });

  it('renders customer-service variant with slot type filter and expanded slot details', async () => {
    const user = userEvent.setup();

    const customSnapshot: ScheduleManagerSnapshot = {
      perspective: 'trainer',
      week: {
        start: '2025-04-07',
        end: '2025-04-13',
        days: [
          {
            date: '2025-04-07',
            slots: [
              {
                id: 'slot-1',
                branchId: 'branch-a',
                branchLabel: 'Downtown',
                slotDate: '2025-04-07',
                startTime: '09:00',
                endTime: '10:00',
                slotType: 'Trial',
                slotStatus: 'confirmed',
                trainerName: 'Coach A',
                notes: 'Trial slot note',
                participants: [
                  { id: 'member-1', role: 'MEMBER', name: 'Alice', outcome: 'Scheduled' },
                  { id: 'trainer-1', role: 'TRAINER', name: 'Coach A' },
                  { id: 'note-1', role: 'NOTE', name: 'Reminder', rawText: 'Bring forms' },
                ],
              },
              {
                id: 'slot-2',
                branchId: 'branch-a',
                branchLabel: 'Downtown',
                slotDate: '2025-04-07',
                startTime: '10:00',
                endTime: '11:00',
                slotType: 'Follow-up',
                slotStatus: 'pending',
                trainerName: 'Coach B',
                participants: [
                  { id: 'member-2', role: 'MEMBER', name: 'Brian' },
                  { id: 'trainer-2', role: 'TRAINER', name: 'Coach B' },
                ],
              },
            ],
          },
        ],
      },
      weeklyTrainerTotals: [],
      monthToDateTotals: [],
      midCycleTotals: [],
      monthOptions: ['2025-04'],
      selectedMonth: '2025-04',
      availableBranches: ['Downtown'],
      activeBranch: null,
      generatedAt: '2025-04-07T00:00:00.000Z',
      staffSupportTotals: undefined,
    };

    apiGet.mockImplementationOnce((url: string, config?: { params?: Record<string, unknown> }) => {
      requests.push({ url, params: config?.params ?? {} });
      return Promise.resolve(customSnapshot);
    });

    let renderResult: ReturnType<typeof renderWithQueryClient> | undefined;
    await act(async () => {
      renderResult = renderWithQueryClient(
        <ScheduleManagerPanel
          translationBase="test.scheduleManager"
          variant="customer-service"
        />,
      );
    });

    activeUnmount = renderResult?.unmount;

    await waitFor(() => expect(requests.length).toBeGreaterThan(0));

  await expandScheduleSection(user);

    const selectElements = await screen.findAllByRole('combobox');
    expect(selectElements).toHaveLength(3);

    expect(screen.queryByTestId('schedule-summary-weekly')).toBeNull();

    await screen.findByText('Trial slot note');
    expect(screen.getByText('Highlights')).toBeInTheDocument();

    await act(async () => {
      await user.selectOptions(selectElements[2], 'Follow-up');
    });

    await waitFor(() => {
      expect(screen.queryByText('09:00 - 10:00')).not.toBeInTheDocument();
    });
    expect(screen.getByText('10:00 - 11:00')).toBeInTheDocument();
  });

  it('renders staff variant with support totals and hides trainer summaries', async () => {
    const user = userEvent.setup();
    const staffSnapshot: ScheduleManagerSnapshot = {
      perspective: 'staff',
      week: {
        start: '2025-02-03',
        end: '2025-02-09',
        days: [
          {
            date: '2025-02-03',
            slots: [
              {
                id: 'slot-week-1',
                branchId: 'branch-a',
                branchLabel: 'Mega Kuningan',
                slotDate: '2025-02-03',
                startTime: '09:00',
                endTime: '10:00',
                slotType: 'Free Trial',
                slotStatus: 'confirmed',
                trainerName: 'Coach Rina',
                notes: null,
                participants: [
                  {
                    id: 'staff-lia-slot',
                    role: 'STAFF',
                    name: 'Front Desk Lia',
                    email: 'lia.ops@school.id',
                    staffProfileId: 'staff-lia',
                    staffDisplayName: 'Front Desk Lia',
                    staffRole: 'Front Desk',
                  },
                  { id: 'member-week-1', role: 'MEMBER', name: 'Jamie Prospect', outcome: 'ATTENDED' },
                ],
              },
            ],
          },
          {
            date: '2025-02-04',
            slots: [
              {
                id: 'slot-week-2',
                branchId: 'branch-a',
                branchLabel: 'Mega Kuningan',
                slotDate: '2025-02-04',
                startTime: '11:00',
                endTime: '12:30',
                slotType: 'Trial Follow-up',
                slotStatus: 'confirmed',
                trainerName: 'Coach Bayu',
                notes: null,
                participants: [
                  {
                    id: 'staff-ika-slot',
                    role: 'STAFF',
                    name: 'Ika Ops',
                    email: 'ika.ops@school.id',
                    staffDisplayName: 'Ika Ops',
                    staffRole: 'Operations',
                  },
                ],
              },
            ],
          },
        ],
      },
      weeklyTrainerTotals: [],
      monthToDateTotals: [],
      midCycleTotals: [],
      monthOptions: ['2025-02'],
      selectedMonth: '2025-02',
      availableBranches: ['Mega Kuningan', 'Grand Indonesia'],
      activeBranch: 'Mega Kuningan',
      generatedAt: '2025-02-03T10:00:00.000Z',
      staffSupportTotals: {
        weekly: [
          {
            staffProfileId: 'staff-lia',
            displayName: 'Front Desk Lia',
            email: 'lia.ops@school.id',
            role: 'Front Desk',
            slotsSupported: 3,
            coverageHours: 4,
            trialTouchpoints: 2,
            memberTouchpoints: 8,
          },
          {
            staffProfileId: null,
            displayName: 'Ika Ops',
            email: 'ika.ops@school.id',
            role: 'Operations',
            slotsSupported: 2,
            coverageHours: 3.5,
            trialTouchpoints: 1,
            memberTouchpoints: 4,
          },
        ],
        monthToDate: [
          {
            staffProfileId: 'staff-lia',
            displayName: 'Front Desk Lia',
            email: 'lia.ops@school.id',
            role: 'Front Desk',
            slotsSupported: 6,
            coverageHours: 8,
            trialTouchpoints: 3,
            memberTouchpoints: 15,
          },
          {
            staffProfileId: null,
            displayName: 'Ika Ops',
            email: 'ika.ops@school.id',
            role: 'Operations',
            slotsSupported: 4,
            coverageHours: 5,
            trialTouchpoints: 2,
            memberTouchpoints: 9,
          },
        ],
        midCycle: [
          {
            staffProfileId: 'staff-lia',
            displayName: 'Front Desk Lia',
            email: 'lia.ops@school.id',
            role: 'Front Desk',
            slotsSupported: 4,
            coverageHours: 5,
            trialTouchpoints: 2,
            memberTouchpoints: 10,
          },
          {
            staffProfileId: null,
            displayName: 'Ika Ops',
            email: 'ika.ops@school.id',
            role: 'Operations',
            slotsSupported: 3,
            coverageHours: 4,
            trialTouchpoints: 1,
            memberTouchpoints: 6,
          },
        ],
      },
    };

    apiGet.mockImplementationOnce((url: string, config?: { params?: Record<string, unknown> }) => {
      requests.push({ url, params: config?.params ?? {} });
      return Promise.resolve(staffSnapshot);
    });

    let renderResult: ReturnType<typeof renderWithQueryClient> | undefined;
    await act(async () => {
      renderResult = renderWithQueryClient(
        <ScheduleManagerPanel translationBase="test.scheduleManager" variant="staff" />,
      );
    });
    activeUnmount = renderResult?.unmount;

    await waitFor(() => expect(requests.length).toBeGreaterThan(0));

    expect(requests[0]).toMatchObject({
      url: '/scheduling/schedule-manager',
    });
  expect(requests[0].params).toMatchObject({ perspective: 'staff' });

    await expandScheduleSection(user);

    expect(screen.queryByTestId('schedule-summary-weekly')).toBeNull();

    const weeklySummary = await screen.findByTestId('schedule-staff-summary-weekly');
    const weeklySummaryText = weeklySummary.textContent ?? '';
    expect(weeklySummaryText).toMatch(/2 staf/);
    expect(weeklySummaryText).toMatch(/5 slot didukung/);
    expect(weeklySummaryText).toMatch(/7[.,]5 jam coverage/);
    expect(weeklySummaryText).toMatch(/3 interaksi trial/);
    expect(weeklySummaryText).toMatch(/12 interaksi member/);

    const tables = screen.getAllByRole('table');
    expect(tables).toHaveLength(3);

  expect(screen.getAllByText('Front Desk Lia').length).toBeGreaterThan(1);
  expect(within(tables[0]).getByText('Ika Ops')).toBeInTheDocument();
  expect(within(tables[0]).getByText('Operations')).toBeInTheDocument();

    expect(within(tables[0]).getByText('3.5')).toBeInTheDocument();

    const monthSummary = screen.getByTestId('schedule-staff-summary-monthToDate');
    const monthSummaryText = monthSummary.textContent ?? '';
    expect(monthSummaryText).toMatch(/2 staf/);
    expect(monthSummaryText).toMatch(/10 slot didukung/);
    expect(monthSummaryText).toMatch(/13(?:[.,]0)? jam coverage/);

    const midCycleSummary = screen.getByTestId('schedule-staff-summary-midCycle');
    const midSummaryText = midCycleSummary.textContent ?? '';
    expect(midSummaryText).toMatch(/2 staf/);
    expect(midSummaryText).toMatch(/7 slot didukung/);
    expect(midSummaryText).toMatch(/9(?:[.,]0)? jam coverage/);
  });
});
