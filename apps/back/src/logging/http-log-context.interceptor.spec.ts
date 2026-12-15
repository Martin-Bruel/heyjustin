import { Controller, Get, type INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { HttpLogContextInterceptor } from './http-log-context.interceptor.js';
import { assignLogContext, currentLogContext } from './log-context.js';

@Controller('things')
class ThingsController {
  @Get(':id')
  async read() {
    assignLogContext({ companyId: 'c1' });
    await new Promise((resolve) => setTimeout(resolve, 1));
    return currentLogContext();
  }
}

describe('HttpLogContextInterceptor', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ThingsController],
      providers: [
        { provide: APP_INTERCEPTOR, useClass: HttpLogContextInterceptor },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('runs the handler in a flow named after the route, never its ids', async () => {
    const response = await request(app.getHttpServer()).get('/things/42');

    expect(response.body).toEqual({
      type: 'http',
      route: 'GET /things/:id',
      companyId: 'c1',
    });
  });

  it('leaves no flow behind once the request is answered', async () => {
    await request(app.getHttpServer()).get('/things/1');

    expect(currentLogContext()).toBeUndefined();
  });
});
