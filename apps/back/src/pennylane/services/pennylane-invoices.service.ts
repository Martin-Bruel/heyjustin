import {
  ACCEPTED_FILE_TYPES,
  type PennylaneFile,
} from '../models/pennylane-file.js';
import type { PennylaneInvoiceStatus } from '../models/pennylane-invoice-status.js';
import type { SupplierInvoiceImport } from '../models/supplier-invoice-import.js';
import { Injectable } from '@nestjs/common';
import { PennylaneApiError } from '../errors/pennylane-api.error.js';
import { PennylaneClient } from '../pennylane.client.js';
import type {
  PennylaneFileAttachmentBody,
  PennylaneSupplierInvoiceBody,
} from '../models/pennylane-api.types.js';

/** A company's supplier invoices: the file, then the invoice that refers to it. */
@Injectable()
export class PennylaneInvoicesService {
  constructor(private readonly pennylaneClient: PennylaneClient) {}

  /** Uploads the receipt; the id is used by `importSupplierInvoice`. */
  async uploadFile(companyId: string, file: PennylaneFile): Promise<number> {
    const extension = ACCEPTED_FILE_TYPES.get(file.mimeType);
    if (!extension) {
      throw new PennylaneApiError('unsupportedFile', {
        method: 'POST',
        path: '/file_attachments',
      });
    }
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(file.data)], { type: file.mimeType }),
      file.filename ?? `receipt.${extension}`,
    );
    const attachment =
      await this.pennylaneClient.request<PennylaneFileAttachmentBody>(
        companyId,
        {
          method: 'POST',
          path: '/file_attachments',
          form,
        },
      );
    return attachment.id;
  }

  /** The id of the imported supplier invoice. */
  async importSupplierInvoice(
    companyId: string,
    invoice: SupplierInvoiceImport,
  ): Promise<number> {
    // calendar dates are stored at UTC midnight
    const date = invoice.issuedOn.toISOString().slice(0, 10);
    const amounts = {
      currency_amount: amountOf(invoice.totalCents),
      currency_tax: amountOf(invoice.vatCents),
    };
    const imported =
      await this.pennylaneClient.request<PennylaneSupplierInvoiceBody>(
        companyId,
        {
          method: 'POST',
          path: '/supplier_invoices/import',
          json: {
            file_attachment_id: invoice.fileAttachmentId,
            supplier_id: invoice.supplierId,
            date,
            // a receipt is paid when issued
            deadline: date,
            currency: invoice.currency,
            ...amounts,
            currency_amount_before_tax: amountOf(
              invoice.totalCents - invoice.vatCents,
            ),
            invoice_lines: [{ ...amounts, vat_rate: invoice.vatRate }],
            import_as_incomplete: false,
            external_reference: invoice.externalReference,
          },
          // the uploaded file may not be processed yet
          retryOnConflict: true,
        },
      );
    return imported.id;
  }

  /**
   * These invoices as Pennylane has them; an id missing from the result was
   * deleted in Pennylane.
   */
  async findInvoiceStatusByIds(
    companyId: string,
    ids: number[],
  ): Promise<PennylaneInvoiceStatus[]> {
    if (ids.length === 0) return [];
    const invoices = await this.pennylaneClient.listAll<
      PennylaneSupplierInvoiceBody & {
        reconciled: boolean;
        archived_at: string | null;
      }
    >(companyId, {
      path: '/supplier_invoices',
      query: {
        filter: [{ field: 'id', operator: 'in', value: ids.map(String) }],
      },
    });
    return invoices.map((invoice) => ({
      id: invoice.id,
      reconciled: invoice.reconciled,
      archived: invoice.archived_at !== null,
    }));
  }

  /** Matches a bank transaction with the invoice: both become reconciled. */
  async matchTransaction(
    companyId: string,
    invoiceId: number,
    transactionId: number,
  ): Promise<void> {
    await this.pennylaneClient.request<void>(companyId, {
      method: 'POST',
      path: `/supplier_invoices/${invoiceId}/matched_transactions`,
      json: { transaction_id: transactionId },
    });
  }
}

/** 1250 → "12.50": Pennylane wants amounts as decimal strings. */
function amountOf(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new RangeError('amount must be a non-negative integer of cents');
  }
  return `${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}
