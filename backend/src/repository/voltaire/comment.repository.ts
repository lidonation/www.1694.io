import { readResponsePage } from '../../interactions/response-page';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Comment } from 'src/entities/comment.entity';
import { DataSource, Repository } from 'typeorm';

@Injectable()
export class CommentRepository extends Repository<Comment> {
  constructor(
    @InjectDataSource('default')
    private dataSource: DataSource,
  ) {
    super(Comment, dataSource.createEntityManager());
  }

  async createComment(comment: Partial<Comment>): Promise<Comment> {
    const newComment = this.create(comment);
    return this.save(newComment);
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
    if (parentEntity === 'note') {
      const [note] = await this.dataSource.query<{ visibility: string }[]>(
        'SELECT visibility FROM note WHERE id=$1 AND "deletedAt" IS NULL',
        [parentId],
      );
      if (!note || note.visibility === 'myself') return [];
    }
    return (
      await readResponsePage(this.dataSource, parentId, parentEntity, {
        offset: 0,
        limit: 2147483647,
      })
    ).comments;
  }
}
