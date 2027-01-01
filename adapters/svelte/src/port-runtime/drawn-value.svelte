<!-- Draws what React draws from a value: elements as data, a snippet, text or a list of them -->
<script lang="ts">
  import type { Component } from 'svelte';
  import { captureHost, hostInstance, hostProps } from '@symbiote-native/svelte/native-view-bridge';
  import { isChildHandle, isToken } from './child-token';
  import { indexDrawnChildren } from '@symbiote-native/engine/port-runtime';
  import { isDrawnElement } from '@symbiote-native/engine/port-runtime';

  let { value }: { value: unknown } = $props();

  const isComponent = (type: unknown): type is Component<Record<string, unknown>> =>
    typeof type === 'function';
  // A bag writes attributes only, so the `ref` of an element goes beside it as an attachment
  const bagOf = ({ ref: _taken, ...rest }: Record<string, unknown>) => rest;
  const refOf = ({ ref: callback }: Record<string, unknown>) =>
    captureHost((host) => {
      if (typeof callback === 'function') callback(hostInstance(host) ?? null);
    });
</script>

{#snippet draw(value: unknown)}
  {#if Array.isArray(value)}
    {#each indexDrawnChildren(value) as [key, item] (key)}
      {@render draw(item)}
    {/each}
  {:else if isDrawnElement(value)}
    {#if typeof value.type === 'string'}
      <svelte:element this={value.type} {@attach refOf(value.props)} {@attach hostProps(bagOf(value.props))}>
        {@render draw(value.children ?? value.props.children)}
      </svelte:element>
    {:else if isComponent(value.type)}
      {@const Drawn = value.type}
      <Drawn {...value.props}>
        {@render draw(value.children ?? value.props.children)}
      </Drawn>
    {/if}
  {:else if isChildHandle(value)}
    {@render value.snippet()}
  {:else if typeof value === 'function'}
    {@render value()}
  {:else if value !== null && value !== undefined && typeof value !== 'boolean' && !isToken(value)}
    {value}
  {/if}
{/snippet}

{@render draw(value)}
