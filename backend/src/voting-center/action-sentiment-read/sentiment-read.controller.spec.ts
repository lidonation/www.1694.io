import 'reflect-metadata';
import { UnauthorizedException } from '@nestjs/common';
import {
  METHOD_METADATA,
  PATH_METADATA,
  HEADERS_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { SentimentReadController } from './sentiment-read.controller';

const action = `${'a'.repeat(64)}#2`;
function setup() {
  const require = vi.fn().mockRejectedValue(new UnauthorizedException());
  const readNetwork = vi.fn().mockResolvedValue({ action, network: null });
  const read = vi.fn();
  const controller = new SentimentReadController(
    { require } as never,
    { readNetwork, read } as never,
  );
  return { controller, require, readNetwork, read };
}

describe('sentiment routes', () => {
  it('lets visitors read the network aggregate without resolving a session', async () => {
    const { controller, require, readNetwork, read } = setup();
    await expect(
      controller.readNetwork({ ip: '192.0.2.1' } as Request, action),
    ).resolves.toEqual({
      action,
      network: null,
    });
    expect(readNetwork).toHaveBeenCalledExactlyOnceWith(action);
    expect(require).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });

  it('limits requests before gateway access and separates clients', async () => {
    const { controller, readNetwork } = setup();
    const req = { ip: '192.0.2.1' } as Request;
    for (let i = 0; i < 60; i++) await controller.readNetwork(req, action);
    expect(() => controller.readNetwork(req, action)).toThrow(
      'Too many sentiment requests',
    );
    expect(readNetwork).toHaveBeenCalledTimes(60);
    await controller.readNetwork({ ip: '192.0.2.2' } as Request, action);
    expect(readNetwork).toHaveBeenCalledTimes(61);
  });
  it('keeps the existing sentiment route authenticated', async () => {
    const { controller, require, read } = setup();
    const request = { headers: {} } as Request;
    await expect(controller.read(action, request)).rejects.toMatchObject({
      status: 401,
    });
    expect(require).toHaveBeenCalledWith(request);
    expect(read).not.toHaveBeenCalled();
  });

  it('registers a no-store GET route with the parsed action reference validation', () => {
    const method = Object.getOwnPropertyDescriptor(
      SentimentReadController.prototype,
      'readNetwork',
    )?.value as object;
    expect(Reflect.getMetadata(PATH_METADATA, SentimentReadController)).toBe(
      'voting-center',
    );
    expect(Reflect.getMetadata(PATH_METADATA, method)).toBe(
      'actions/:action/network-sentiment',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, method)).toBe(0);
    expect(Reflect.getMetadata(HEADERS_METADATA, method)).toContainEqual({
      name: 'Cache-Control',
      value: 'no-store',
    });
    const params = Reflect.getMetadata(
      ROUTE_ARGS_METADATA,
      SentimentReadController,
      'readNetwork',
    ) as Record<string, unknown>;
    const argument = Object.values(params)[0] as {
      data: string;
      pipes: { transform: (value: string) => unknown }[];
    };
    expect(argument.data).toBe('action');
    expect(argument.pipes[0].transform(action)).toBe(action);
    expect(() => argument.pipes[0].transform('invalid')).toThrow();
  });
});
