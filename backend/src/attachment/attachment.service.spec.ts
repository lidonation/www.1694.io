import { Attachment } from 'src/entities/attachment.entity';
import { IpfsService } from 'src/ipfs/ipfs.service';
import { AttachmentRepository } from 'src/repository/voltaire/attachment.repository';
import { AttachmentService } from './attachment.service';

describe('AttachmentService IPFS upload', () => {
  it('relies on the upload pin instead of pinning a second time', async () => {
    const ipfs = {
      uploadAttachmentToIPFS: jest.fn().mockResolvedValue({
        ipfs_hash: 'bafy',
        name: 'file.txt',
        size: 5,
        state: 'queued',
      }),
      pinAttachmentToIPFS: jest.fn(),
    };
    const service = new AttachmentService(
      {} as AttachmentRepository,
      ipfs as unknown as IpfsService,
    );
    const form = new FormData();

    await expect(service.uploadAttachmentToIPFS(form)).resolves.toEqual({
      ipfs_hash: 'bafy',
      name: 'file.txt',
      size: 5,
      state: 'queued',
    });
    expect(ipfs.uploadAttachmentToIPFS).toHaveBeenCalledWith(form);
    expect(ipfs.pinAttachmentToIPFS).not.toHaveBeenCalled();
  });
});

describe('AttachmentService generated uploads', () => {
  const createAttachment = jest.fn<
    Promise<Attachment>,
    [Partial<Attachment>]
  >();
  const findOne = jest.fn();
  const service = new AttachmentService(
    { createAttachment, findOne } as unknown as AttachmentRepository,
    {} as IpfsService,
  );
  const upload = (originalname: string, buffer = Buffer.from('new file')) =>
    service.insertAttachment(
      { originalname, buffer } as Express.Multer.File,
      'application/pdf',
      null,
      'note',
    );

  beforeEach(() => {
    jest.clearAllMocks();
    createAttachment.mockImplementation((row) =>
      Promise.resolve({ id: 1, ...row } as Attachment),
    );
  });

  it('stores separate generated names and returns only the name and type', async () => {
    const first = await upload('report.PDF', Buffer.from('first'));
    const second = await upload('report.PDF', Buffer.from('second'));
    expect(first.name).toMatch(/^[a-f0-9]{32}\.pdf$/);
    expect(second.name).toMatch(/^[a-f0-9]{32}\.pdf$/);
    expect(first).toEqual({
      name: first.name,
      attachmentType: 'pdf',
    });
    expect(second).toEqual({
      name: second.name,
      attachmentType: 'pdf',
    });
    expect(first.name).not.toBe(second.name);
    expect(createAttachment.mock.calls.map(([row]) => row.url)).toEqual([
      Buffer.from('first'),
      Buffer.from('second'),
    ]);
    expect(findOne).not.toHaveBeenCalled();
  });

  it.each([
    'no-extension',
    '.hidden',
    'report.',
    'report.bad-ext',
    'report.☃',
  ])('omits missing or unusual extensions: %s', async (name) => {
    expect((await upload(name)).name).toMatch(/^[a-f0-9]{32}$/);
  });

  it('propagates a storage collision without reading a stored row', async () => {
    const error = Object.assign(new Error('write failed'), { code: '23505' });
    createAttachment.mockRejectedValueOnce(error);
    findOne.mockResolvedValue({
      name: 'report.pdf',
      url: Buffer.from('stored file'),
    });
    await expect(upload('report.pdf')).rejects.toBe(error);
    expect(findOne).not.toHaveBeenCalled();
  });
});
