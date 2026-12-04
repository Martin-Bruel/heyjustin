import { Logger } from '../../logging/index.js';
import { Injectable } from '@nestjs/common';
import {
  transformFrenchVatRateToPennylaneVatRate,
  PennylaneApiError,
  PennylaneSuppliersService,
  PennylaneInvoicesService,
} from '../../pennylane/index.js';
import { TicketFileNotFoundError } from '../errors/ticket-file-not-found.error.js';
import { UnexpectedTicketStatusError } from '../errors/unexpected-ticket-status.error.js';
import { UnsupportedPennylaneVatRateError } from '../errors/unsupported-pennylane-vat-rate.error.js';
import { PennylaneInfo } from '../models/pennylane-info.js';
import type { Ticket } from '../models/ticket.js';
import { TicketRepository } from '../repositories/ticket.repository.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';
import { TicketReactionService } from './ticket-reaction.service.js';

/** Issue kept on the ticket when the error is unknown: fixed, no data. */
const IMPORT_FAILED = 'Could not import into Pennylane';

/**
 * Imports a validated (IMPORTING) ticket into Pennylane: its supplier
 * (created when new), its file, then the supplier invoice. Ends
 * PENDING_MATCH, or FAILED with the issue.
 *
 * Runs once (decision 020): an import cut halfway (the server restarted)
 * is not resumed. The invoice carries the ticket id as `external_reference`,
 * which Pennylane refuses twice: a ticket is never imported twice.
 */
@Injectable()
export class ImportTicketService {
  private readonly logger = new Logger(ImportTicketService.name);

  constructor(
    private readonly ticketRepository: TicketRepository,
    private readonly pennylaneSuppliersService: PennylaneSuppliersService,
    private readonly pennylaneInvoicesService: PennylaneInvoicesService,
    private readonly ticketReactionService: TicketReactionService,
  ) {}

  async import(ticket: Ticket): Promise<void> {
    if (!ticket.isImporting()) {
      throw new UnexpectedTicketStatusError(
        ticket.id,
        ticket.status,
        'IMPORTING',
      );
    }
    const { companyId } = ticket;
    const { invoiceDetails } = ticket.state;
    const startedAt = Date.now();

    try {
      // Pennylane's code of the rate: always French, the reading refuses
      // the others (decision 016)
      const vatRate = transformFrenchVatRateToPennylaneVatRate(
        invoiceDetails.vatRateBasisPoints,
      );
      if (!vatRate) {
        throw new UnsupportedPennylaneVatRateError(
          ticket.id,
          invoiceDetails.vatRateBasisPoints,
        );
      }
      const file = await this.ticketRepository.findFile(ticket.id);
      if (!file) throw new TicketFileNotFoundError(ticket.id);

      // Create the supplier if not known in Pennylane (not connected: a
      // PennylaneApiError at this first call)
      let supplierId = invoiceDetails.supplier.pennylaneId;
      if (supplierId === null) {
        const createdSupplier = await this.pennylaneSuppliersService.create(
          companyId,
          {
            name: invoiceDetails.supplier.name,
            vatNumber: invoiceDetails.supplier.vatNumber,
            regNo: invoiceDetails.supplier.registrationNumber,
          },
        );
        supplierId = createdSupplier.id;
      }
      // Upload the file to Pennylane
      const fileAttachmentId = await this.pennylaneInvoicesService.uploadFile(
        companyId,
        file,
      );
      // Import the supplier invoice into Pennylane
      const invoiceId =
        await this.pennylaneInvoicesService.importSupplierInvoice(companyId, {
          fileAttachmentId,
          supplierId,
          issuedOn: invoiceDetails.issuedOn,
          dueOn: invoiceDetails.dueOn,
          totalCents: invoiceDetails.totalCents,
          vatCents: invoiceDetails.vatCents,
          currency: invoiceDetails.currency,
          vatRate,
          externalReference: ticket.id,
        });

      this.logger.log('Ticket imported into Pennylane', {
        event: TICKET_LOG_EVENTS.importSucceeded,
        durationMs: Date.now() - startedAt,
        supplierCreated: invoiceDetails.supplier.pennylaneId === null,
      });
      // Update the ticket with its invoice in Pennylane
      ticket.recordPennylaneImport(
        new PennylaneInfo(supplierId, invoiceId, new Date()),
      );
    } catch (error) {
      // ...or with the issue: Pennylane's (fixed, safe to show) or
      // a fixed one, never the text of an unknown error (an incident)
      const durationMs = Date.now() - startedAt;
      if (error instanceof PennylaneApiError) {
        this.logger.warn('Pennylane import failed', {
          event: TICKET_LOG_EVENTS.importFailed,
          durationMs,
          ...error.toLogFields(),
        });
        ticket.fail(error.message);
      } else {
        this.logger.error('Pennylane import failed', error, {
          event: TICKET_LOG_EVENTS.importFailed,
          durationMs,
        });
        ticket.fail(IMPORT_FAILED);
      }
    }

    // Save the ticket and sync the reaction (📥 or ❌)
    await this.ticketRepository.save(ticket);
    await this.ticketReactionService.syncReaction(ticket);
  }
}
