import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseService } from './database/database.service.js';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: DatabaseService,
          useValue: { query: async () => ({ rows: [{ '?column?': 1 }] }) },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });

    it('should report liveness', () => {
      expect(appController.getLiveness()).toMatchObject({ status: 'ok' });
    });

    it('should report readiness', async () => {
      await expect(appController.getReadiness()).resolves.toMatchObject({ status: 'ready' });
    });
  });
});
