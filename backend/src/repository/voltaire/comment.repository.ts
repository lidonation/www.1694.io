import { uploadReceiptsByText } from '../../attachment/upload-bindings';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Comment } from 'src/entities/comment.entity';
import { DataSource, Repository } from 'typeorm';
import { ReactionRepository } from './reactions.repository';

@Injectable()
export class CommentRepository extends Repository<Comment> {
  constructor(
    @InjectDataSource('default')
    private dataSource: DataSource,
    private readonly reactionRepository: ReactionRepository,
  ) {
    super(Comment, dataSource.createEntityManager());
  }

  async findById(id: number) {
    return this.findOne({ where: { id } });
  }

  async findByParent(parentId: number, parentEntity: string) {
    return this.createQueryBuilder('comment')
      .where('comment.parentId = :parentId', { parentId })
      .andWhere('comment.parentEntity = :parentEntity', { parentEntity })
      .getMany();
  }

  async getCommentsWithReactionsAndReplies(
    parentId: number,
    parentEntity: string,
  ) {
    const comments = await this.findByParent(parentId, parentEntity);
    const uploadsByComment = await uploadReceiptsByText(
      this.dataSource.manager,
      comments.map((comment) => comment.id),
      'response',
    );

    // Process each comment recursively
    for (const comment of comments) {
      const uploads = uploadsByComment.get(comment.id) ?? [];
      comment['uploads'] = uploads;
      comment['attachments'] = uploads.map((upload) => upload.id);
      // Get reactions for this comment
      comment.reactions = await this.reactionRepository.findByParent(
        comment.id,
        'comment',
      );

      // Get nested comments recursively
      comment['comments'] = await this.getCommentsWithReactionsAndReplies(
        comment.id,
        'comment',
      );
    }

    // Sort by creation date (newest first)
    const sortedComments = comments.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    return sortedComments;
  }
}
