import { z } from 'zod';
import { Prisma, type Ticket as TicketRow } from '../../prisma/index.js';
import { InvoiceDetails } from '../models/invoice-details.js';
import { PennylaneInfo } from '../models/pennylane-info.js';
import { SourceMessage } from '../models/source-message.js';
import { Ticket } from '../models/ticket.js';
import {
  FAILURE_CODES,
  type ManualMatchingCode,
  type TicketStateOf,
  type TicketStatus,
} from '../models/ticket-state.js';
import { InconsistentTicketRowError } from './inconsistent-ticket-row.error.js';

/**
 * Conversion between the flat `Ticket` table and the domain `Ticket`.
 * The table keeps every column nullable; the domain state union decides which
 * ones are filled for a given status. Pennylane ids are int64 columns
 * (`bigint`) and `number`s in the domain, as in Pennylane's JSON: exact up
 * to 2^53.
 */

/** Domain → row: flattens the state, columns unused by the status are set to null. */
export function toTicketRow(ticket: Ticket) {
  const state = ticket.state;
  const invoiceDetails =
    'invoiceDetails' in state ? state.invoiceDetails : null;
  const pennylaneInfo = 'pennylaneInfo' in state ? state.pennylaneInfo : null;

  return {
    id: ticket.id,
    companyId: ticket.companyId,
    userId: ticket.userId,
    channel: ticket.source.channel,
    sourceMessageId: ticket.source.messageId,
    caption: ticket.caption,
    createdAt: ticket.createdAt,
    status: state.status,
    // the user's one place waiting for the connection (unique column)
    connectionWaitUserId: ticket.isWaitingForConnection ? ticket.userId : null,
    displayedReaction: ticket.displayedReaction,

    supplierName: invoiceDetails?.supplier.name ?? null,
    supplierVatNumber: invoiceDetails?.supplier.vatNumber ?? null,
    supplierRegistrationNumber:
      invoiceDetails?.supplier.registrationNumber ?? null,
    supplierPennylaneId: toBigInt(invoiceDetails?.supplier.pennylaneId),
    issuedOn: invoiceDetails?.issuedOn ?? null,
    dueOn: invoiceDetails?.dueOn ?? null,
    totalCents: invoiceDetails?.totalCents ?? null,
    vatCents: invoiceDetails?.vatCents ?? null,
    // SQL NULL: a JSON column takes Prisma.DbNull, not null
    vatLines: invoiceDetails
      ? invoiceDetails.vatLines.map((line) => ({ ...line }))
      : Prisma.DbNull,
    currency: invoiceDetails?.currency ?? 'EUR',

    validatedAt: ticket.validatedAt,

    pennylaneSupplierId: toBigInt(pennylaneInfo?.supplierId),
    pennylaneInvoiceId: toBigInt(pennylaneInfo?.invoiceId),
    importedAt: pennylaneInfo?.importedAt ?? null,

    errorCode:
      state.status === 'FAILED' || state.status === 'MANUAL'
        ? state.errorCode
        : null,
  } satisfies Prisma.TicketUncheckedCreateInput;
}

/** Row → domain: rebuilds the state union, throws if the row is inconsistent. */
export function toTicket(row: TicketRow): Ticket {
  return Ticket.restore({
    id: row.id,
    companyId: row.companyId,
    userId: row.userId,
    source: new SourceMessage(row.channel, row.sourceMessageId),
    caption: row.caption,
    createdAt: row.createdAt,
    validatedAt: row.validatedAt,
    displayedReaction: row.displayedReaction,
    state: STATE_BUILDERS[row.status](row),
  });
}

/**
 * One builder per status. The mapped type makes it exhaustive and checks each
 * builder returns the right variant: a missing status, a wrong shape, or a
 * schema status unknown to the domain all fail to compile.
 */
type StateBuilders = {
  [S in TicketStatus]: (row: TicketRow) => TicketStateOf<S>;
};

/** Fields shared by every status after the reading. */
const invoiceDetailsFieldsOf = (row: TicketRow) => ({
  invoiceDetails: invoiceDetailsOf(row),
});

/** Fields shared by every status after the Pennylane import. */
const importFieldsOf = (row: TicketRow) => ({
  ...invoiceDetailsFieldsOf(row),
  pennylaneInfo: pennylaneInfoOf(row),
});

const STATE_BUILDERS: StateBuilders = {
  RECEIVED: (row) => ({
    status: 'RECEIVED',
    beforeConnection: row.connectionWaitUserId !== null,
  }),
  DUPLICATE: () => ({ status: 'DUPLICATE' }),
  AWAITING_CONNECTION: (row) => ({
    status: 'AWAITING_CONNECTION',
    ...invoiceDetailsFieldsOf(row),
  }),
  AWAITING_VALIDATION: (row) => ({
    status: 'AWAITING_VALIDATION',
    ...invoiceDetailsFieldsOf(row),
  }),
  IMPORTING: (row) => ({ status: 'IMPORTING', ...invoiceDetailsFieldsOf(row) }),
  CANCELLED: (row) => ({ status: 'CANCELLED', ...invoiceDetailsFieldsOf(row) }),
  PENDING_MATCH: (row) => ({ status: 'PENDING_MATCH', ...importFieldsOf(row) }),
  MANUAL: (row) => ({
    status: 'MANUAL',
    ...importFieldsOf(row),
    errorCode: errorCodeAmong(row, MANUAL_MATCHING_CODES),
  }),
  MATCHED: (row) => ({ status: 'MATCHED', ...importFieldsOf(row) }),
  FAILED: (row) => ({
    status: 'FAILED',
    errorCode: errorCodeAmong(row, FAILURE_CODES),
    // a ticket can fail before or after the reading
    invoiceDetails: row.totalCents === null ? null : invoiceDetailsOf(row),
  }),
};

function invoiceDetailsOf(row: TicketRow): InvoiceDetails {
  return new InvoiceDetails({
    supplier: {
      name: required(row, 'supplierName'),
      vatNumber: row.supplierVatNumber,
      registrationNumber: row.supplierRegistrationNumber,
      pennylaneId:
        row.supplierPennylaneId === null
          ? null
          : Number(row.supplierPennylaneId),
    },
    issuedOn: required(row, 'issuedOn'),
    dueOn: required(row, 'dueOn'),
    totalCents: required(row, 'totalCents'),
    vatCents: required(row, 'vatCents'),
    vatLines: vatLinesOf(row),
    currency: row.currency,
  });
}

/** What the `vatLines` JSON column holds (toTicketRow writes it). */
const vatLinesSchema = z
  .array(
    z.object({
      rateBasisPoints: z.number().int(),
      netCents: z.number().int(),
      vatCents: z.number().int(),
    }),
  )
  .min(1);

function vatLinesOf(row: TicketRow): InvoiceDetails['vatLines'] {
  const vatLines = vatLinesSchema.safeParse(row.vatLines);
  if (!vatLines.success) {
    throw new InconsistentTicketRowError(
      row.id,
      `status ${row.status} but vatLines is not a list of VAT lines`,
    );
  }
  return vatLines.data;
}

function pennylaneInfoOf(row: TicketRow): PennylaneInfo {
  return new PennylaneInfo(
    Number(required(row, 'pennylaneSupplierId')),
    Number(required(row, 'pennylaneInvoiceId')),
    required(row, 'importedAt'),
  );
}

function toBigInt(id: number | null | undefined): bigint | null {
  return id === null || id === undefined ? null : BigInt(id);
}

const MANUAL_MATCHING_CODES: readonly ManualMatchingCode[] = [
  'TICKET_INVOICE_NOT_IN_PENNYLANE',
  'TICKET_NO_MATCH_IN_TIME',
];

/** The row's error code, one of the codes of its status (`knownCodes`). */
function errorCodeAmong<Code extends string>(
  row: TicketRow,
  knownCodes: readonly Code[],
): Code {
  const errorCode = required(row, 'errorCode');
  const knownCode = knownCodes.find((known) => known === errorCode);
  if (!knownCode) {
    throw new InconsistentTicketRowError(
      row.id,
      `status ${row.status} but errorCode "${errorCode}" is not one of its codes`,
    );
  }
  return knownCode;
}

function required<K extends keyof TicketRow>(
  row: TicketRow,
  column: K,
): NonNullable<TicketRow[K]> {
  const value = row[column];
  if (value === null || value === undefined) {
    throw new InconsistentTicketRowError(
      row.id,
      `status ${row.status} but ${String(column)} is empty`,
    );
  }
  return value as NonNullable<TicketRow[K]>;
}
