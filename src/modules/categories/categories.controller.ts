import { Controller, Body, Get, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionClaims } from '../../common/interfaces/session-claims';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CategoryDto } from './dto/category.dto';
import { CategoriesService } from './categories.service';
@Controller('vault/categories')
@UseGuards(JwtAuthGuard)
export class CategoriesController {
  constructor(private service: CategoriesService) {}
  @Get() list(@CurrentUser() user: SessionClaims) {
    return this.service.list(user.sub);
  }
  @Post() create(@CurrentUser() user: SessionClaims, @Body() input: CategoryDto) {
    return this.service.create(user.sub, input.name);
  }
}
