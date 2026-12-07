import React from 'react';
import renderer, { act } from 'react-test-renderer';
import ToggleButton from './ToggleButton';
import ReactiveBase from '../basic/ReactiveBase';

const DATA = [
	{ label: 'Cheap', value: 'cheap' },
	{ label: 'Moderate', value: 'moderate' },
	{ label: 'Pricey', value: 'pricey' },
];

const renderToggleButton = (props, baseProps = {}) => {
	let tree;
	act(() => {
		tree = renderer.create(
			<ReactiveBase
				app="test"
				url="https://a03a1cb71321:75b6603d-9456-4a5a-af6b-a487b309eb61@localhost:800"
				{...baseProps}
			>
				<ToggleButton componentId="price" dataField="price" data={DATA} {...props} />
			</ReactiveBase>,
		);
	});
	return tree;
};

const getActiveLabels = tree =>
	tree.root
		.findAll(node => node.type === 'a' && /\bactive\b/.test(node.props.className))
		.map(node => node.props.children);

const clickButton = (tree, label) => {
	const button = tree.root.find(node => node.type === 'a' && node.props.children === label);
	act(() => {
		button.props.onClick({ preventDefault: () => {} });
	});
};

const withSearchParams = search => ({ getSearchParams: () => search });

afterEach(() => {
	window.history.replaceState({}, '', '/');
});

it('should restore a multiSelect selection from the URL written by URLParams', () => {
	const tree = renderToggleButton({ URLParams: true });
	clickButton(tree, 'Moderate');
	clickButton(tree, 'Pricey');
	const { search } = window.location;
	act(() => tree.unmount());

	const restored = renderToggleButton({ URLParams: true }, withSearchParams(search));
	expect(getActiveLabels(restored)).toEqual(['Moderate', 'Pricey']);
});

it('should restore a multiSelect selection from labels in the URL', () => {
	const search = `?price=${encodeURIComponent(JSON.stringify(['Cheap', 'Pricey']))}`;
	const tree = renderToggleButton({ URLParams: true }, withSearchParams(search));
	expect(getActiveLabels(tree)).toEqual(['Cheap', 'Pricey']);
});

it('should restore a multiSelect selection from values in the URL', () => {
	const search = `?price=${encodeURIComponent(JSON.stringify(['cheap', 'pricey']))}`;
	const tree = renderToggleButton({ URLParams: true }, withSearchParams(search));
	expect(getActiveLabels(tree)).toEqual(['Cheap', 'Pricey']);
});

it('should restore a single selection from the URL written by URLParams', () => {
	const tree = renderToggleButton({ URLParams: true, multiSelect: false });
	clickButton(tree, 'Moderate');
	const { search } = window.location;
	act(() => tree.unmount());

	const restored = renderToggleButton(
		{ URLParams: true, multiSelect: false },
		withSearchParams(search),
	);
	expect(getActiveLabels(restored)).toEqual(['Moderate']);
});

it('should prefer an item value over another item label when both match', () => {
	const data = [
		{ label: 'Moderate', value: 'cheap' },
		{ label: 'cheap', value: 'pricey' },
	];
	const tree = renderToggleButton({ data, defaultValue: ['cheap'] });
	expect(getActiveLabels(tree)).toEqual(['Moderate']);
});
